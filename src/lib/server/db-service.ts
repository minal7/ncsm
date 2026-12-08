import { directoryFields } from "../event-directory";
import { directoryImage } from "./events/public-image";
import { eventIds, newestRsvp, resolveEvent } from "./events/aliases";
import { MESSAGE_RECEIPT_BATCH_SIZE } from "@/types";
import {
  FieldValue,
  Timestamp,
  type DocumentData,
  type DocumentReference,
  type Firestore,
  type QuerySnapshot,
} from "firebase-admin/firestore";
import type {
  Car,
  CarEvent,
  CallSession,
  Comment,
  Conversation,
  DirectMessage,
  EventAttendee,
  FollowRelation,
  InteractionUser,
  Notification,
  Post,
  Spot,
  User,
} from "@/types";

const MAX_LIST_LIMIT = 100;
const MAX_TEXT_CONTENT = 4000;
const MAX_MESSAGE_CONTENT = 8000;
const DOC_SEGMENT_RE = /^[A-Za-z0-9_-]{1,200}$/;
const CONVERSATION_CALL_PREFIX = "conv";
const E2EE_BACKUP_ALGORITHM = "PBKDF2-AES-GCM";
const E2EE_BACKUP_MIN_ITERATIONS = 100_000;
const E2EE_BACKUP_MAX_ITERATIONS = 1_000_000;

type RecordValue = Record<string, unknown>;

export class DbApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = "bad_request") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type ParsedCallRef =
  | { mode: "global"; callId: string }
  | { mode: "conversation"; callId: string; conversationId: string };

function toDate(value: unknown): Date {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  if (
    value &&
    typeof value === "object" &&
    "seconds" in value &&
    typeof (value as { seconds: unknown }).seconds === "number"
  ) {
    return new Date((value as { seconds: number }).seconds * 1000);
  }
  return new Date(0);
}

function isRecord(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireRecord(value: unknown, label = "payload"): RecordValue {
  if (!isRecord(value)) {
    throw new DbApiError(400, `${label} must be an object`, "invalid_payload");
  }
  return value;
}

function requireString(
  value: unknown,
  label: string,
  { min = 1, max = 500 }: { min?: number; max?: number } = {}
): string {
  if (typeof value !== "string") {
    throw new DbApiError(400, `${label} must be a string`, "invalid_payload");
  }
  const trimmed = value.trim();
  if (trimmed.length < min) {
    throw new DbApiError(400, `${label} is required`, "invalid_payload");
  }
  if (trimmed.length > max) {
    throw new DbApiError(400, `${label} exceeds max length (${max})`, "invalid_payload");
  }
  return trimmed;
}

function optionalString(value: unknown, max = 500): string | undefined {
  if (value == null) return undefined;
  if (typeof value !== "string") return undefined;
  return value.trim().slice(0, max);
}

function optionalVerbatimString(value: unknown, max = 500): string | undefined {
  if (value == null) return undefined;
  if (typeof value !== "string") return undefined;
  return value.slice(0, max);
}

function requireDocId(value: unknown, label: string): string {
  const id = requireString(value, label, { min: 1, max: 200 });
  if (!DOC_SEGMENT_RE.test(id)) {
    throw new DbApiError(400, `${label} has invalid characters`, "invalid_payload");
  }
  return id;
}

function requireNumber(
  value: unknown,
  label: string,
  { min, max }: { min?: number; max?: number } = {}
): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    throw new DbApiError(400, `${label} must be a number`, "invalid_payload");
  }
  if (min != null && value < min) {
    throw new DbApiError(400, `${label} must be >= ${min}`, "invalid_payload");
  }
  if (max != null && value > max) {
    throw new DbApiError(400, `${label} must be <= ${max}`, "invalid_payload");
  }
  return value;
}

function requireStringArray(
  value: unknown,
  label: string,
  { maxItems = 100, maxLen = 500 }: { maxItems?: number; maxLen?: number } = {}
): string[] {
  if (!Array.isArray(value)) {
    throw new DbApiError(400, `${label} must be an array`, "invalid_payload");
  }
  if (value.length > maxItems) {
    throw new DbApiError(400, `${label} exceeds max items (${maxItems})`, "invalid_payload");
  }
  return value.map((item, index) => requireString(item, `${label}[${index}]`, { min: 0, max: maxLen }));
}

function clampLimit(value: unknown, fallback = 50): number {
  if (typeof value !== "number" || Number.isNaN(value)) return fallback;
  return Math.max(1, Math.min(MAX_LIST_LIMIT, Math.floor(value)));
}

function hasOwnField<T extends object, K extends PropertyKey>(obj: T, key: K): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function assertSameUser(requestedUid: string, authUid: string): void {
  if (requestedUid !== authUid) {
    throw new DbApiError(403, "You cannot access another user's private data.", "forbidden");
  }
}

function parseCollectionPath(raw: unknown): string[] {
  const value = requireString(raw, "collectionName", { min: 1, max: 300 });
  const parts = value.split("/").filter(Boolean);
  if (parts.length === 0 || parts.length % 2 === 0) {
    throw new DbApiError(400, "collectionName must point to a collection path", "invalid_payload");
  }
  for (const part of parts) {
    if (!DOC_SEGMENT_RE.test(part)) {
      throw new DbApiError(400, "collectionName contains invalid path segments", "invalid_payload");
    }
  }
  return parts;
}

function nestedDocRefFromCollectionPath(
  db: Firestore,
  collectionPathSegments: string[],
  docId: string
): DocumentReference<DocumentData> {
  if (collectionPathSegments.length === 1) {
    return db.collection(collectionPathSegments[0]).doc(docId);
  }

  let collectionRef = db.collection(collectionPathSegments[0]);
  for (let i = 1; i < collectionPathSegments.length; i += 2) {
    const parentDocId = collectionPathSegments[i];
    const childCollection = collectionPathSegments[i + 1];
    collectionRef = collectionRef.doc(parentDocId).collection(childCollection);
  }

  return collectionRef.doc(docId);
}

function normalizeSessionDescription(
  value: RTCSessionDescriptionInit | RTCSessionDescription
): RTCSessionDescriptionInit {
  const normalized: RTCSessionDescriptionInit = { type: value.type };
  if (typeof value.sdp === "string") {
    normalized.sdp = value.sdp;
  }
  return normalized;
}

function parseCallRef(value: string): ParsedCallRef {
  const parts = value.split(":");
  if (parts.length === 3 && parts[0] === CONVERSATION_CALL_PREFIX) {
    return {
      mode: "conversation",
      conversationId: parts[1],
      callId: parts[2],
    };
  }
  return { mode: "global", callId: value };
}

function toConversationCallRef(conversationId: string, callId: string): string {
  return `${CONVERSATION_CALL_PREFIX}:${conversationId}:${callId}`;
}

function isFirestoreFailedPrecondition(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; message?: unknown };
  if (candidate.code === 9 || candidate.code === "9" || candidate.code === "failed-precondition") {
    return true;
  }
  if (typeof candidate.message === "string") {
    return candidate.message.toUpperCase().includes("FAILED_PRECONDITION");
  }
  return false;
}

function normalizeDisplayCar(value: unknown): User["displayCar"] | null | undefined {
  if (value === null) return null;
  if (!isRecord(value)) return undefined;

  const make = optionalString(value.make, 100);
  const model = optionalString(value.model, 100);
  const yearValue = value.year;
  const year = typeof yearValue === "number" ? Math.trunc(yearValue) : undefined;
  const carId = optionalString(value.carId, 200);

  if (!make || !model || year == null || Number.isNaN(year)) {
    return undefined;
  }

  return {
    make,
    model,
    year,
    ...(carId ? { carId } : {}),
  };
}

function normalizeE2EEPrivateKeyBackup(
  value: unknown,
  options: { allowNull?: boolean; strict?: boolean } = {}
): User["e2eePrivateKeyBackup"] | null | undefined {
  const { allowNull = false, strict = false } = options;
  if (value === null) {
    return allowNull ? null : undefined;
  }
  if (!isRecord(value)) {
    if (strict && value !== undefined) {
      throw new DbApiError(400, "e2eePrivateKeyBackup must be an object", "invalid_payload");
    }
    return undefined;
  }

  const version = typeof value.version === "number" ? Math.trunc(value.version) : undefined;
  const algorithm = optionalString(value.algorithm, 64);
  const iterations = typeof value.iterations === "number" ? Math.trunc(value.iterations) : undefined;
  const salt = optionalString(value.salt, 4096);
  const iv = optionalString(value.iv, 4096);
  const ciphertext = optionalString(value.ciphertext, 50000);

  const valid =
    version != null &&
    version >= 1 &&
    algorithm === E2EE_BACKUP_ALGORITHM &&
    iterations != null &&
    Number.isFinite(iterations) &&
    iterations >= E2EE_BACKUP_MIN_ITERATIONS &&
    iterations <= E2EE_BACKUP_MAX_ITERATIONS &&
    Boolean(salt) &&
    Boolean(iv) &&
    Boolean(ciphertext);

  if (!valid) {
    if (strict) {
      throw new DbApiError(400, "e2eePrivateKeyBackup is invalid", "invalid_payload");
    }
    return undefined;
  }

  const backup: User["e2eePrivateKeyBackup"] = {
    version,
    algorithm: E2EE_BACKUP_ALGORITHM,
    iterations,
    salt: salt!,
    iv: iv!,
    ciphertext: ciphertext!,
  };

  if (value.createdAt) {
    backup.createdAt = toDate(value.createdAt);
  }
  if (value.updatedAt) {
    backup.updatedAt = toDate(value.updatedAt);
  }

  return backup;
}

function normalizeE2EEPasskeyBackup(
  value: unknown,
  options: { allowNull?: boolean; strict?: boolean } = {}
): User["e2eePasskeyBackup"] | null | undefined {
  const { allowNull = false, strict = false } = options;
  if (value === null) {
    return allowNull ? null : undefined;
  }
  if (!isRecord(value)) {
    if (strict && value !== undefined) {
      throw new DbApiError(400, "e2eePasskeyBackup must be an object", "invalid_payload");
    }
    return undefined;
  }

  const version = typeof value.version === "number" ? Math.trunc(value.version) : undefined;
  const algorithm = optionalString(value.algorithm, 64);
  const credentialId = optionalString(value.credentialId, 4096);
  const prfSalt = optionalString(value.prfSalt, 4096);
  const iv = optionalString(value.iv, 4096);
  const ciphertext = optionalString(value.ciphertext, 50000);

  const valid =
    version != null &&
    version >= 1 &&
    algorithm === "AES-GCM" &&
    Boolean(credentialId) &&
    Boolean(prfSalt) &&
    Boolean(iv) &&
    Boolean(ciphertext);

  if (!valid) {
    if (strict) {
      throw new DbApiError(400, "e2eePasskeyBackup is invalid", "invalid_payload");
    }
    return undefined;
  }

  const backup: User["e2eePasskeyBackup"] = {
    version,
    algorithm: "AES-GCM",
    credentialId: credentialId!,
    prfSalt: prfSalt!,
    iv: iv!,
    ciphertext: ciphertext!,
  };
  if (value.createdAt) backup.createdAt = toDate(value.createdAt);
  if (value.updatedAt) backup.updatedAt = toDate(value.updatedAt);
  return backup;
}

function mapPost(doc: { id: string; data: () => DocumentData | undefined }): Post {
  const data = doc.data() || {};
  return {
    id: doc.id,
    authorId: String(data.authorId || ""),
    authorName: String(data.authorName || "User"),
    authorPhoto: String(data.authorPhoto || ""),
    content: String(data.content || ""),
    images: Array.isArray(data.images)
      ? (data.images as unknown[]).filter((value): value is string => typeof value === "string")
      : [],
    carTag: normalizeDisplayCar(data.carTag) || undefined,
    likes: typeof data.likesCount === "number" ? data.likesCount : 0,
    comments: typeof data.commentsCount === "number" ? data.commentsCount : 0,
    createdAt: toDate(data.createdAt),
  };
}

function mapComment(
  doc: { id: string; data: () => DocumentData | undefined },
  postId: string
): Comment {
  const data = doc.data() || {};
  return {
    id: doc.id,
    postId,
    authorId: String(data.authorId || ""),
    authorName: String(data.authorName || "User"),
    authorPhoto: String(data.authorPhoto || ""),
    content: String(data.content || ""),
    likes: typeof data.likesCount === "number" ? data.likesCount : 0,
    replyTo: optionalString(data.replyTo),
    replyToName: optionalString(data.replyToName),
    createdAt: toDate(data.createdAt),
    authorCarTag: normalizeDisplayCar(data.authorCarTag) || undefined,
  };
}

function mapCar(doc: { id: string; data: () => DocumentData | undefined }): Car {
  const data = doc.data() || {};
  return {
    id: doc.id,
    ownerId: String(data.ownerId || ""),
    ownerName: String(data.ownerName || "User"),
    ownerPhoto: String(data.ownerPhoto || ""),
    make: String(data.make || ""),
    model: String(data.model || ""),
    year: typeof data.year === "number" ? data.year : 0,
    color: String(data.color || ""),
    description: String(data.description || ""),
    images: Array.isArray(data.images)
      ? (data.images as unknown[]).filter((value): value is string => typeof value === "string")
      : [],
    specs: isRecord(data.specs) ? data.specs : undefined,
    mods: Array.isArray(data.mods)
      ? (data.mods as unknown[]).filter((value): value is string => typeof value === "string")
      : [],
    likes: typeof data.likesCount === "number" ? data.likesCount : 0,
    createdAt: toDate(data.createdAt),
  };
}

function mapEvent(doc: { id: string; data: () => DocumentData | undefined }): CarEvent {
  const data = doc.data() || {};

  return {
    id: doc.id,
    title: String(data.title || ""),
    description: String(data.description || ""),
    image: directoryImage(doc.id, data.directoryPublished === true, data.image),
    date: toDate(data.date),
    endDate: data.endDate ? toDate(data.endDate) : undefined,
    location: String(data.location || ""),
    address: String(data.address || ""),
    ...directoryFields(data),
    organizer: String(data.organizer || ""),
    attendees: typeof data.attendeesCount === "number" ? data.attendeesCount : 0,
    maxAttendees: typeof data.maxAttendees === "number" ? data.maxAttendees : undefined,
    category: String(data.category || "meetup") as CarEvent["category"],
    tags: Array.isArray(data.tags)
      ? (data.tags as unknown[]).filter((value): value is string => typeof value === "string")
      : [],
  };
}

function mapUser(doc: { id: string; data: () => DocumentData | undefined }): User {
  const data = doc.data() || {};
  const e2eePrivateKeyBackup = normalizeE2EEPrivateKeyBackup(data.e2eePrivateKeyBackup);
  return {
    uid: doc.id,
    displayName: String(data.displayName || ""),
    email: String(data.email || ""),
    photoURL: String(data.photoURL || ""),
    bannerURL: String(data.bannerURL || ""),
    bio: String(data.bio || ""),
    location: String(data.location || ""),
    joinedAt: toDate(data.joinedAt),
    carsCount: typeof data.carsCount === "number" ? data.carsCount : 0,
    followersCount: typeof data.followersCount === "number" ? data.followersCount : 0,
    followingCount: typeof data.followingCount === "number" ? data.followingCount : 0,
    displayCar: normalizeDisplayCar(data.displayCar) || undefined,
    e2eePublicKey: optionalString(data.e2eePublicKey, 8192),
    e2eePrivateKeyBackup: e2eePrivateKeyBackup || undefined,
    e2eePasskeyBackup: normalizeE2EEPasskeyBackup(data.e2eePasskeyBackup) || undefined,
    e2eeKeySecret: optionalString(data.e2eeKeySecret, 8192),
    notificationSettings: isRecord(data.notificationSettings) ? {
      likes: data.notificationSettings.likes !== false,
      comments: data.notificationSettings.comments !== false,
      follows: data.notificationSettings.follows !== false,
      events: data.notificationSettings.events !== false,
      messages: data.notificationSettings.messages !== false,
      email: data.notificationSettings.email === true,
    } : undefined,
    privacySettings: isRecord(data.privacySettings) ? {
      profilePublic: data.privacySettings.profilePublic !== false,
      showLocation: data.privacySettings.showLocation !== false,
      showEmail: data.privacySettings.showEmail === true,
      allowDMs: data.privacySettings.allowDMs !== false,
      sendReadReceipts: data.privacySettings.sendReadReceipts === true,
    } : undefined,
  };
}

/**
 * Remove server-recoverable key material before returning a user.
 * The legacy key secret is ALWAYS stripped (it must never leave the server).
 * The wrapped backups are returned only to the account owner, who needs them
 * to restore the private key on a new device; peers only get the public key.
 */
function sanitizeUserForViewer(user: User, isOwner: boolean): User {
  const sanitized: User = { ...user };
  delete sanitized.e2eeKeySecret;
  if (!isOwner) {
    delete sanitized.e2eePrivateKeyBackup;
    delete sanitized.e2eePasskeyBackup;
    const privacy = user.privacySettings;
    if (privacy) {
      sanitized.privacySettings = { ...privacy };
      delete sanitized.privacySettings.sendReadReceipts;
    }
    if (privacy?.showEmail !== true) sanitized.email = "";
    if (privacy?.showLocation === false) delete sanitized.location;
    if (privacy?.profilePublic === false) {
      sanitized.email = "";
      delete sanitized.location;
      delete sanitized.bio;
      delete sanitized.bannerURL;
      delete sanitized.displayCar;
    }
  }
  return sanitized;
}

function acceptsDirectMessages(profile: unknown): boolean {
  return !isRecord(profile) || !isRecord(profile.privacySettings) ||
    profile.privacySettings.allowDMs !== false;
}

function mapFollow(doc: { id: string; data: () => DocumentData | undefined }): FollowRelation {
  const data = doc.data() || {};
  return {
    id: doc.id,
    followerId: String(data.followerId || ""),
    followerName: String(data.followerName || "Unknown"),
    followerPhoto: String(data.followerPhoto || ""),
    followedId: String(data.followedId || ""),
    followedName: String(data.followedName || "Unknown"),
    followedPhoto: String(data.followedPhoto || ""),
    createdAt: toDate(data.createdAt),
  };
}

// Firestore's timestamp key preserves the order of commits within a millisecond.
function messageTimeKey(value: unknown): string {
  if (value == null) return "";
  return (value instanceof Timestamp ? value : Timestamp.fromDate(toDate(value))).valueOf();
}

function deliveredThrough(data: RecordValue, uid: string): string {
  if (!isRecord(data.deliveredThrough)) return "";
  const token = data.deliveredThrough[uid];
  return typeof token === "string" ? token : "";
}

function pendingDeliveryToken(data: RecordValue, uid: string): string | undefined {
  const latest = messageTimeKey(data.lastMessageTime);
  return data.lastMessage && latest > deliveredThrough(data, uid) ? latest : undefined;
}

function mapConversation(
  doc: { id: string; data: () => DocumentData | undefined },
  userId: string
): Conversation {
  const data = doc.data() || {};
  const participants = Array.isArray(data.participants)
    ? (data.participants as unknown[]).filter((value): value is string => typeof value === "string")
    : [];
  const otherId = participants.find((value) => value !== userId) || "";

  const names = isRecord(data.participantNames) ? data.participantNames : {};
  const photos = isRecord(data.participantPhotos) ? data.participantPhotos : {};
  const unreadCounts = isRecord(data.unreadCounts) ? data.unreadCounts : {};

  return {
    id: doc.id,
    participantId: otherId,
    participantName: String(names[otherId] || "Unknown"),
    participantPhoto: String(photos[otherId] || ""),
    lastMessage: data.lastMessageEncrypted === true
      ? "Encrypted message"
      : data.lastMessageEncrypted === false
        ? String(data.lastMessage || "")
        : data.lastMessage ? "Message" : "",
    lastMessageTime: toDate(data.lastMessageTime),
    unread: typeof unreadCounts[userId] === "number" ? Number(unreadCounts[userId]) : 0,
    deliveryToken: pendingDeliveryToken(data, userId),
  };
}

function mapMessage(
  doc: { id: string; data: () => DocumentData | undefined },
  conversationId: string,
  viewerId: string,
  peerDelivery: string
): DirectMessage {
  const data = doc.data() || {};
  const encrypted = Boolean(data.encrypted);
  const viewed = typeof data.readReceiptShared === "boolean";
  const sentAt = messageTimeKey(data.timestamp);
  const delivered = viewed || Boolean(sentAt && sentAt <= peerDelivery);
  return {
    id: doc.id,
    conversationId,
    senderId: String(data.senderId || ""),
    content: encrypted ? "" : String(data.content || ""),
    encrypted,
    ...(data.senderId === viewerId
      ? { receipt: data.readReceiptShared === true ? "read" : delivered ? "delivered" : "sent" }
      : { viewed }),
    ciphertext: optionalString(data.ciphertext, 20_000),
    iv: optionalString(data.iv, 1024),
    senderPublicKey: optionalString(data.senderPublicKey, 8192),
    recipientPublicKey: optionalString(data.recipientPublicKey, 8192),
    attachmentUrl: optionalString(data.attachmentUrl, 2048),
    attachmentType:
      data.attachmentType === "image"
        ? "image"
        : undefined,
    timestamp: toDate(data.timestamp),
  };
}

function mapCall(doc: { id: string; data: () => DocumentData | undefined }): CallSession {
  const data = doc.data() || {};
  return {
    id: doc.id,
    conversationId: String(data.conversationId || ""),
    callerId: String(data.callerId || ""),
    calleeId: String(data.calleeId || ""),
    type: data.type === "video" ? "video" : "audio",
    status:
      data.status === "active" || data.status === "ended" || data.status === "declined"
        ? data.status
        : "ringing",
    offer: isRecord(data.offer)
      ? (data.offer as unknown as RTCSessionDescriptionInit)
      : undefined,
    answer: isRecord(data.answer)
      ? (data.answer as unknown as RTCSessionDescriptionInit)
      : undefined,
    createdAt: toDate(data.createdAt),
    answeredAt: data.answeredAt ? toDate(data.answeredAt) : undefined,
    endedAt: data.endedAt ? toDate(data.endedAt) : undefined,
    endedBy: optionalString(data.endedBy, 200),
  };
}

function mapConversationCall(conversationId: string, data: RecordValue): CallSession | null {
  const activeCall = isRecord(data.activeCall) ? data.activeCall : undefined;
  if (!activeCall) return null;
  const callId = optionalString(activeCall.callId, 200);
  if (!callId) return null;
  return {
    id: toConversationCallRef(conversationId, callId),
    conversationId,
    callerId: optionalString(activeCall.callerId, 200) || "",
    calleeId: optionalString(activeCall.calleeId, 200) || "",
    type: activeCall.type === "video" ? "video" : "audio",
    status:
      activeCall.status === "active" || activeCall.status === "ended" || activeCall.status === "declined"
        ? activeCall.status
        : "ringing",
    offer: isRecord(activeCall.offer)
      ? (activeCall.offer as unknown as RTCSessionDescriptionInit)
      : undefined,
    answer: isRecord(activeCall.answer)
      ? (activeCall.answer as unknown as RTCSessionDescriptionInit)
      : undefined,
    createdAt: toDate(activeCall.createdAt),
    answeredAt: activeCall.answeredAt ? toDate(activeCall.answeredAt) : undefined,
    endedAt: activeCall.endedAt ? toDate(activeCall.endedAt) : undefined,
    endedBy: optionalString(activeCall.endedBy, 200),
  };
}

function mapNotification(doc: { id: string; data: () => DocumentData | undefined }): Notification {
  const data = doc.data() || {};
  return {
    id: doc.id,
    type: ["like", "comment", "follow", "event", "mention"].includes(String(data.type))
      ? (String(data.type) as Notification["type"])
      : "event",
    actorName: String(data.actorName || "User"),
    actorPhoto: String(data.actorPhoto || ""),
    actorId: String(data.actorId || ""),
    message: String(data.message || ""),
    targetUrl: String(data.targetUrl || "/"),
    read: Boolean(data.read),
    createdAt: toDate(data.createdAt),
  };
}

function mapLikeUser(doc: { id: string; data: () => DocumentData | undefined }): InteractionUser {
  const data = doc.data() || {};
  return {
    userId: doc.id,
    userName: String(data.userName || "User"),
    userPhoto: String(data.userPhoto || ""),
    createdAt: toDate(data.createdAt),
  };
}

function mapEventAttendee(doc: { id: string; data: () => DocumentData | undefined }): EventAttendee | null {
  const data = doc.data() || {};
  const status = data.status === "going" || data.status === "interested" ? data.status : null;
  if (!status) return null;

  return {
    userId: doc.id,
    userName: String(data.userName || "User"),
    userPhoto: String(data.userPhoto || ""),
    createdAt: toDate(data.rsvpDate),
    status,
    guestCount: typeof data.guestCount === "number" ? data.guestCount : 0,
    carsToDisplay: Array.isArray(data.carsToDisplay)
      ? (data.carsToDisplay as unknown[]).filter((value): value is string => typeof value === "string")
      : [],
    note: optionalString(data.note, 500),
  };
}

async function requireConversationParticipant(
  db: Firestore,
  conversationId: string,
  userId: string
): Promise<RecordValue> {
  const snap = await db.collection("conversations").doc(conversationId).get();
  if (!snap.exists) {
    throw new DbApiError(404, "Conversation not found", "not_found");
  }
  const data = snap.data() as RecordValue;
  assertConversationParticipant(data, userId);
  return data;
}

function assertConversationParticipant(data: RecordValue, userId: string): void {
  if (!Array.isArray(data.participants) || !data.participants.includes(userId)) {
    throw new DbApiError(403, "You are not a participant in this conversation", "forbidden");
  }
}

async function runSafeQuery(
  label: string,
  loader: () => Promise<QuerySnapshot<DocumentData>>
): Promise<QuerySnapshot<DocumentData> | null> {
  try {
    return await loader();
  } catch (error) {
    console.warn(`Skipping profile reference sync for ${label}:`, error);
    return null;
  }
}

async function commitUpdatesInChunks(
  db: Firestore,
  updates: Array<{ ref: DocumentReference<DocumentData>; data: Record<string, unknown> }>
): Promise<void> {
  const chunkSize = 400;
  for (let index = 0; index < updates.length; index += chunkSize) {
    const chunk = updates.slice(index, index + chunkSize);
    const batch = db.batch();
    for (const update of chunk) {
      batch.update(update.ref, update.data);
    }
    try {
      await batch.commit();
    } catch (error) {
      console.warn("Batch profile sync chunk failed; retrying individual updates.", error);
      for (const update of chunk) {
        try {
          await update.ref.update(update.data);
        } catch (singleError) {
          console.warn("Skipping profile sync update for document:", update.ref.path, singleError);
        }
      }
    }
  }
}

async function opListPosts(db: Firestore, payload: RecordValue): Promise<{ posts: Post[] }> {
  const limitCount = clampLimit(payload.limitCount, 50);
  const snap = await db.collection("posts").orderBy("createdAt", "desc").limit(limitCount).get();
  return { posts: snap.docs.map(mapPost) };
}

async function opGetPost(db: Firestore, payload: RecordValue): Promise<{ post: Post | null }> {
  const postId = requireDocId(payload.postId, "postId");
  const snap = await db.collection("posts").doc(postId).get();
  if (!snap.exists) {
    return { post: null };
  }
  return { post: mapPost(snap) };
}

async function opReportPost(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ ok: true }> {
  const postId = requireDocId(payload.postId, "postId");
  const postRef = db.collection("posts").doc(postId);
  const reportRef = db.collection("postReports").doc(`${postId}.${encodeURIComponent(authUid)}`);
  await db.runTransaction(async (tx) => {
    const report = await tx.get(reportRef);
    if (report.exists) return;
    const post = await tx.get(postRef);
    if (!post.exists) {
      throw new DbApiError(404, "Post not found", "not_found");
    }
    const postAuthorId = mapPost(post).authorId;
    if (postAuthorId === authUid) {
      throw new DbApiError(400, "You cannot report your own post", "invalid_payload");
    }
    tx.set(reportRef, {
      postId,
      postAuthorId,
      reporterId: authUid,
      createdAt: FieldValue.serverTimestamp(),
    });
  });
  return { ok: true };
}

async function opCreatePost(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ id: string }> {
  const authorId = requireDocId(payload.authorId, "authorId");
  assertSameUser(authorId, authUid);

  const authorName = requireString(payload.authorName, "authorName", { min: 1, max: 120 });
  const authorPhoto = optionalString(payload.authorPhoto, 2048) || "";
  const content = requireString(payload.content, "content", { min: 1, max: MAX_TEXT_CONTENT });
  const images = requireStringArray(payload.images, "images", { maxItems: 8, maxLen: 2048 });
  const carTag = normalizeDisplayCar(payload.carTag) || undefined;

  const ref = await db.collection("posts").add({
    authorId,
    authorName,
    authorPhoto,
    content,
    images,
    ...(carTag ? { carTag } : {}),
    likesCount: 0,
    commentsCount: 0,
    createdAt: FieldValue.serverTimestamp(),
  });

  return { id: ref.id };
}

async function opToggleLike(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ liked: boolean }> {
  const collectionPath = parseCollectionPath(payload.collectionName);
  const docId = requireDocId(payload.docId, "docId");
  const userId = requireDocId(payload.userId, "userId");
  assertSameUser(userId, authUid);

  const meta = isRecord(payload.meta) ? payload.meta : {};

  let userName = optionalString(meta.userName, 120) || "";
  let userPhoto = optionalString(meta.userPhoto, 2048) || "";
  if (!userName) {
    const profileSnap = await db.collection("users").doc(userId).get();
    const profile = profileSnap.exists ? (profileSnap.data() as RecordValue) : null;
    userName = optionalString(profile?.displayName, 120) || "User";
    userPhoto = optionalString(profile?.photoURL, 2048) || userPhoto;
  }

  const targetRef = nestedDocRefFromCollectionPath(db, collectionPath, docId);
  const likeRef = targetRef.collection("likes").doc(userId);
  const userLikedPostRef =
    collectionPath.length === 1 && collectionPath[0] === "posts"
      ? db.collection("users").doc(userId).collection("likedPosts").doc(docId)
      : null;

  const liked = await db.runTransaction(async (tx) => {
    const [targetSnap, likeSnap] = await Promise.all([tx.get(targetRef), tx.get(likeRef)]);

    if (!targetSnap.exists) {
      throw new DbApiError(404, "Target document not found", "not_found");
    }

    const currentLikesRaw = targetSnap.data()?.likesCount;
    const currentLikes = typeof currentLikesRaw === "number" ? currentLikesRaw : 0;

    if (likeSnap.exists) {
      tx.delete(likeRef);
      if (userLikedPostRef) {
        tx.delete(userLikedPostRef);
      }
      tx.update(targetRef, { likesCount: Math.max(0, currentLikes - 1) });
      return false;
    }

    tx.set(likeRef, {
      userId,
      userName: userName || "User",
      userPhoto,
      createdAt: FieldValue.serverTimestamp(),
    });
    if (userLikedPostRef) {
      tx.set(userLikedPostRef, {
        postId: docId,
        likedAt: FieldValue.serverTimestamp(),
      });
    }
    tx.update(targetRef, { likesCount: currentLikes + 1 });
    return true;
  });

  return { liked };
}

async function opCheckLiked(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ liked: boolean }> {
  const collectionPath = parseCollectionPath(payload.collectionName);
  const docId = requireDocId(payload.docId, "docId");
  const userId = requireDocId(payload.userId, "userId");
  assertSameUser(userId, authUid);

  const targetRef = nestedDocRefFromCollectionPath(db, collectionPath, docId);
  const likeRef = targetRef.collection("likes").doc(userId);
  const snap = await likeRef.get();
  return { liked: snap.exists };
}

async function opCountLikes(db: Firestore, payload: RecordValue): Promise<{ count: number }> {
  const collectionPath = parseCollectionPath(payload.collectionName);
  const docId = requireDocId(payload.docId, "docId");

  const targetRef = nestedDocRefFromCollectionPath(db, collectionPath, docId);
  const snap = await targetRef.collection("likes").get();
  return { count: snap.size };
}

async function opListLikes(db: Firestore, payload: RecordValue): Promise<{ users: InteractionUser[] }> {
  const collectionPath = parseCollectionPath(payload.collectionName);
  const docId = requireDocId(payload.docId, "docId");
  const limitCount = clampLimit(payload.limitCount, 100);

  const targetRef = nestedDocRefFromCollectionPath(db, collectionPath, docId);
  const snap = await targetRef.collection("likes").orderBy("createdAt", "desc").limit(limitCount).get();
  return { users: snap.docs.map(mapLikeUser) };
}

async function opListComments(db: Firestore, payload: RecordValue): Promise<{ comments: Comment[] }> {
  const postId = requireDocId(payload.postId, "postId");
  const limitCount = clampLimit(payload.limitCount, 100);
  const snap = await db
    .collection("posts")
    .doc(postId)
    .collection("comments")
    .orderBy("createdAt", "asc")
    .limit(limitCount)
    .get();

  return { comments: snap.docs.map((doc) => mapComment(doc, postId)) };
}

async function opCountComments(db: Firestore, payload: RecordValue): Promise<{ count: number }> {
  const postId = requireDocId(payload.postId, "postId");
  const snap = await db.collection("posts").doc(postId).collection("comments").get();
  return { count: snap.size };
}

async function opAddComment(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ id: string }> {
  const postId = requireDocId(payload.postId, "postId");
  const comment = requireRecord(payload.comment, "comment");

  const authorId = requireDocId(comment.authorId, "comment.authorId");
  assertSameUser(authorId, authUid);

  const authorName = requireString(comment.authorName, "comment.authorName", { min: 1, max: 120 });
  const authorPhoto = optionalString(comment.authorPhoto, 2048) || "";
  const content = requireString(comment.content, "comment.content", {
    min: 1,
    max: MAX_TEXT_CONTENT,
  });
  const replyTo = optionalString(comment.replyTo, 200);
  const replyToName = optionalString(comment.replyToName, 120);
  const authorCarTag = normalizeDisplayCar(comment.authorCarTag) || undefined;

  const postRef = db.collection("posts").doc(postId);
  let commentId = "";

  await db.runTransaction(async (tx) => {
    const postSnap = await tx.get(postRef);
    if (!postSnap.exists) {
      throw new DbApiError(404, "Post not found", "not_found");
    }

    const commentRef = postRef.collection("comments").doc();
    commentId = commentRef.id;

    tx.set(commentRef, {
      authorId,
      authorName,
      authorPhoto,
      content,
      ...(replyTo ? { replyTo, replyToName: replyToName || "" } : {}),
      ...(authorCarTag ? { authorCarTag } : {}),
      likesCount: 0,
      createdAt: FieldValue.serverTimestamp(),
    });

    tx.update(postRef, {
      commentsCount: FieldValue.increment(1),
    });
  });

  return { id: commentId };
}

async function opListCarComments(db: Firestore, payload: RecordValue): Promise<{ comments: Comment[] }> {
  const carId = requireDocId(payload.carId, "carId");
  const limitCount = clampLimit(payload.limitCount, 100);
  const snap = await db
    .collection("cars")
    .doc(carId)
    .collection("comments")
    .orderBy("createdAt", "asc")
    .limit(limitCount)
    .get();

  return {
    comments: snap.docs.map((doc) => mapComment(doc, carId)),
  };
}

async function opAddCarComment(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ id: string }> {
  const carId = requireDocId(payload.carId, "carId");
  const comment = requireRecord(payload.comment, "comment");

  const authorId = requireDocId(comment.authorId, "comment.authorId");
  assertSameUser(authorId, authUid);

  const authorName = requireString(comment.authorName, "comment.authorName", { min: 1, max: 120 });
  const authorPhoto = optionalString(comment.authorPhoto, 2048) || "";
  const content = requireString(comment.content, "comment.content", {
    min: 1,
    max: MAX_TEXT_CONTENT,
  });
  const replyTo = optionalString(comment.replyTo, 200);
  const replyToName = optionalString(comment.replyToName, 120);
  const authorCarTag = normalizeDisplayCar(comment.authorCarTag) || undefined;

  const carRef = db.collection("cars").doc(carId);
  const carSnap = await carRef.get();
  if (!carSnap.exists) {
    throw new DbApiError(404, "Car not found", "not_found");
  }

  const commentRef = await carRef.collection("comments").add({
    authorId,
    authorName,
    authorPhoto,
    content,
    ...(replyTo ? { replyTo, replyToName: replyToName || "" } : {}),
    ...(authorCarTag ? { authorCarTag } : {}),
    likesCount: 0,
    createdAt: FieldValue.serverTimestamp(),
  });

  return { id: commentRef.id };
}

async function opListCars(db: Firestore, payload: RecordValue): Promise<{ cars: Car[] }> {
  const limitCount = clampLimit(payload.limitCount, 100);
  const snap = await db.collection("cars").orderBy("createdAt", "desc").limit(limitCount).get();
  return { cars: snap.docs.map(mapCar) };
}

async function opCreateCar(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ id: string }> {
  const ownerId = requireDocId(payload.ownerId, "ownerId");
  assertSameUser(ownerId, authUid);

  const ownerName = requireString(payload.ownerName, "ownerName", { min: 1, max: 120 });
  const ownerPhoto = optionalString(payload.ownerPhoto, 2048) || "";
  const make = requireString(payload.make, "make", { min: 1, max: 80 });
  const model = requireString(payload.model, "model", { min: 1, max: 80 });
  const year = requireNumber(payload.year, "year", { min: 1880, max: 3000 });
  const color = requireString(payload.color, "color", { min: 1, max: 80 });
  const description = requireString(payload.description, "description", {
    min: 1,
    max: MAX_TEXT_CONTENT,
  });
  const images = requireStringArray(payload.images, "images", { maxItems: 10, maxLen: 2048 });
  const specs = isRecord(payload.specs) ? payload.specs : undefined;
  const mods = Array.isArray(payload.mods)
    ? (payload.mods as unknown[])
        .filter((value): value is string => typeof value === "string")
        .slice(0, 100)
    : undefined;

  const ref = await db.collection("cars").add({
    ownerId,
    ownerName,
    ownerPhoto,
    make,
    model,
    year,
    color,
    description,
    images,
    ...(specs ? { specs } : {}),
    ...(mods ? { mods } : {}),
    likesCount: 0,
    createdAt: FieldValue.serverTimestamp(),
  });

  return { id: ref.id };
}

async function opUpdateCar(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ ok: true }> {
  const carId = requireDocId(payload.carId, "carId");
  const data = requireRecord(payload.data, "data");
  const carRef = db.collection("cars").doc(carId);
  const carSnap = await carRef.get();

  if (!carSnap.exists) {
    throw new DbApiError(404, "Car not found", "not_found");
  }

  const car = mapCar(carSnap);
  assertSameUser(car.ownerId, authUid);

  const update: Record<string, unknown> = {};

  if (hasOwnField(data, "make")) {
    update.make = requireString(data.make, "data.make", { min: 1, max: 80 });
  }
  if (hasOwnField(data, "model")) {
    update.model = requireString(data.model, "data.model", { min: 1, max: 80 });
  }
  if (hasOwnField(data, "year")) {
    update.year = requireNumber(data.year, "data.year", { min: 1880, max: 3000 });
  }
  if (hasOwnField(data, "color")) {
    update.color = requireString(data.color, "data.color", { min: 1, max: 80 });
  }
  if (hasOwnField(data, "description")) {
    update.description = requireString(data.description, "data.description", {
      min: 1,
      max: MAX_TEXT_CONTENT,
    });
  }
  if (hasOwnField(data, "images")) {
    update.images = requireStringArray(data.images, "data.images", { maxItems: 10, maxLen: 2048 });
  }
  if (hasOwnField(data, "mods")) {
    if (data.mods == null) {
      update.mods = FieldValue.delete();
    } else {
      update.mods = requireStringArray(data.mods, "data.mods", {
        maxItems: 100,
        maxLen: 120,
      }).filter(Boolean);
    }
  }
  if (hasOwnField(data, "specs")) {
    if (data.specs == null) {
      update.specs = FieldValue.delete();
    } else {
      const specsData = requireRecord(data.specs, "data.specs");
      const specs: Record<string, unknown> = {};

      if (hasOwnField(specsData, "engine")) {
        const engine = optionalString(specsData.engine, 120);
        if (engine) specs.engine = engine;
      }
      if (hasOwnField(specsData, "horsepower")) {
        if (specsData.horsepower != null && specsData.horsepower !== "") {
          specs.horsepower = requireNumber(specsData.horsepower, "data.specs.horsepower", {
            min: 0,
            max: 100_000,
          });
        }
      }
      if (hasOwnField(specsData, "transmission")) {
        const transmission = optionalString(specsData.transmission, 80);
        if (transmission) specs.transmission = transmission;
      }
      if (hasOwnField(specsData, "drivetrain")) {
        const drivetrain = optionalString(specsData.drivetrain, 80);
        if (drivetrain) specs.drivetrain = drivetrain;
      }
      if (hasOwnField(specsData, "mileage")) {
        if (specsData.mileage != null && specsData.mileage !== "") {
          specs.mileage = requireNumber(specsData.mileage, "data.specs.mileage", {
            min: 0,
            max: 10_000_000,
          });
        }
      }

      update.specs = Object.keys(specs).length > 0 ? specs : FieldValue.delete();
    }
  }

  if (Object.keys(update).length === 0) {
    return { ok: true };
  }

  await carRef.update(update);
  return { ok: true };
}

async function opGetCar(db: Firestore, payload: RecordValue): Promise<{ car: Car | null }> {
  const carId = requireDocId(payload.carId, "carId");
  const snap = await db.collection("cars").doc(carId).get();
  if (!snap.exists) {
    return { car: null };
  }
  return { car: mapCar(snap) };
}

export async function readEventPage(db: Firestore, payload: RecordValue, publicOnly = false) {
  const events = db.collection("events");
  if (payload.eventId) {
    const doc = await resolveEvent(events.doc(requireDocId(payload.eventId, "eventId")));
    return { events: doc.exists && (!publicOnly || doc.get("directoryPublished") === true) ? [mapEvent(doc)] : [] };
  }
  const limit = clampLimit(payload.limitCount, 100);
  let query = publicOnly ? events.where("directoryPublished", "==", true).orderBy("date", "asc") : events.orderBy("date", "asc");
  if (payload.cursor) {
    const cursor = await events.doc(requireDocId(payload.cursor, "cursor")).get();
    if (!cursor.exists || (publicOnly && !cursor.get("directoryPublished") && !cursor.get("mergedInto"))) throw new DbApiError(400, "Invalid event page.");
    query = query.startAfter(cursor);
  }
  const snap = await query.limit(limit).get();
  return { events: snap.docs.filter(doc => !doc.get("mergedInto")).map(mapEvent), ...(snap.docs.length === limit ? { next: snap.docs[limit - 1].id } : {}) };
}

async function opRsvpEvent(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ attending: boolean }> {
  const eventId = requireDocId(payload.eventId, "eventId");
  const userId = requireDocId(payload.userId, "userId");
  assertSameUser(userId, authUid);

  const data = requireRecord(payload.data, "data");
  const status = requireString(data.status, "data.status", { min: 1, max: 20 });
  if (status !== "going" && status !== "interested" && status !== "not-going") {
    throw new DbApiError(400, "data.status must be going, interested, or not-going", "invalid_payload");
  }

  const guestCount = requireNumber(data.guestCount, "data.guestCount", { min: 0, max: 20 });
  const carsToDisplay = requireStringArray(data.carsToDisplay, "data.carsToDisplay", {
    maxItems: 10,
    maxLen: 200,
  });
  const note = optionalString(data.note, 1000);
  const userName = optionalString(data.userName, 120);
  const userPhoto = optionalString(data.userPhoto, 2048);

  await db.runTransaction(async (tx) => {
    const eventSnap = await resolveEvent(db.collection("events").doc(eventId), tx);
    const eventRef = eventSnap.ref;
    if (status !== "not-going" && ["cancelled", "withdrawn"].includes(eventSnap.data()?.listingStatus)) {
      throw new DbApiError(409, "This event is no longer scheduled.");
    }
    if (!eventSnap.exists) {
      throw new DbApiError(404, "Event not found", "not_found");
    }
    const refs = eventIds(eventSnap).map(id => db.collection("events").doc(id).collection("rsvps").doc(userId));
    const existing = (await tx.getAll(...refs)).filter(snap => snap.exists);
    if (status === "not-going") {
      for (const snap of existing) tx.delete(snap.ref);
      if (existing.length) tx.update(eventRef, { attendeesCount: FieldValue.increment(-1) });
      return;
    }
    if (!existing.length) tx.update(eventRef, { attendeesCount: FieldValue.increment(1) });
    for (const snap of existing) if (snap.ref.path !== refs[0].path) tx.delete(snap.ref);
    tx.set(refs[0], {
      userId,
      status,
      guestCount,
      carsToDisplay,
      ...(note ? { note } : {}),
      ...(userName ? { userName } : {}),
      ...(userPhoto ? { userPhoto } : {}),
      rsvpDate: FieldValue.serverTimestamp(),
    });
  });

  return { attending: status !== "not-going" };
}

async function opCheckRsvp(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ attending: boolean; data?: Record<string, unknown> }> {
  const eventId = requireDocId(payload.eventId, "eventId");
  const userId = requireDocId(payload.userId, "userId");
  assertSameUser(userId, authUid);

  const snap = await db.runTransaction(async tx => {
    const event = await resolveEvent(db.collection("events").doc(eventId), tx);
    return newestRsvp(await tx.getAll(...eventIds(event).map(id => db.collection("events").doc(id).collection("rsvps").doc(userId))));
  }, { readOnly: true });
  if (!snap) {
    return { attending: false };
  }

  const data = snap.data() || {};
  return {
    attending: true,
    data: {
      ...data,
      rsvpDate: data.rsvpDate ? toDate(data.rsvpDate) : undefined,
    },
  };
}

async function opListEventAttendees(
  db: Firestore,
  payload: RecordValue
): Promise<{ attendees: EventAttendee[] }> {
  const eventId = requireDocId(payload.eventId, "eventId");
  const rows = await db.runTransaction(async tx => {
    const event = await resolveEvent(db.collection("events").doc(eventId), tx);
    const rosters = await Promise.all(eventIds(event).map(id => tx.get(db.collection("events").doc(id).collection("rsvps"))));
    return rosters.flatMap(roster => roster.docs);
  }, { readOnly: true });
  const attendees = rows
    .map(mapEventAttendee)
    .filter((value): value is EventAttendee => Boolean(value))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  const seen = new Set<string>();
  return { attendees: attendees.filter(a => {
    if (seen.has(a.userId)) return false;
    seen.add(a.userId);
    return true;
  }) };
}

async function opGetUser(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ user: User | null }> {
  const uid = requireDocId(payload.uid, "uid");
  const snap = await db.collection("users").doc(uid).get();
  if (!snap.exists) {
    return { user: null };
  }
  // Peers need only the public key to encrypt; the owner also gets their own
  // wrapped backups so a new device can restore. The legacy key secret is never
  // returned to anyone.
  return { user: sanitizeUserForViewer(mapUser(snap), uid === authUid) };
}

function mapPublicUser(doc: { id: string; data: () => DocumentData | undefined }): User {
  const user = sanitizeUserForViewer(mapUser(doc), false);
  // A user's email opt-in applies to their profile page.
  user.email = "";
  delete user.e2eePublicKey;
  return user;
}

async function opGetAllUsers(db: Firestore): Promise<{ users: User[] }> {
  const snap = await db.collection("users").get();
  return { users: snap.docs.map(mapPublicUser) };
}

async function opListUsers(db: Firestore): Promise<{ users: User[] }> {
  return opGetAllUsers(db);
}

async function opCreateOrUpdateUser(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ ok: true }> {
  const uid = requireDocId(payload.uid, "uid");
  assertSameUser(uid, authUid);

  const data = requireRecord(payload.data, "data");
  const userRef = db.collection("users").doc(uid);
  const existing = await userRef.get();
  const writesLegacyRecoveryMaterial =
    (hasOwnField(data, "e2eePrivateKeyBackup") && data.e2eePrivateKeyBackup != null) ||
    (hasOwnField(data, "e2eePasskeyBackup") && data.e2eePasskeyBackup != null);
  const writesPublicKey = typeof data.e2eePublicKey === "string";

  const update: RecordValue = {
    updatedAt: FieldValue.serverTimestamp(),
  };
  if (existing.exists) {
    // Defensively purge the legacy key secret on every profile write; it must
    // never persist server-side. The wrapped backups are preserved unless the
    // client explicitly updates them below.
    update.e2eeKeySecret = FieldValue.delete();
  }

  if (typeof data.displayName === "string") {
    update.displayName = data.displayName.trim().slice(0, 120) || "User";
  }
  if (typeof data.email === "string") {
    update.email = data.email.trim().slice(0, 320);
  }
  if (typeof data.photoURL === "string") {
    update.photoURL = data.photoURL.trim().slice(0, 2048);
  }
  if (typeof data.bannerURL === "string") {
    update.bannerURL = data.bannerURL.trim().slice(0, 2048);
  }
  if (typeof data.bio === "string") {
    update.bio = data.bio.trim().slice(0, 2000);
  }
  if (typeof data.location === "string") {
    update.location = data.location.trim().slice(0, 200);
  }
  if (typeof data.e2eePublicKey === "string") {
    update.e2eePublicKey = data.e2eePublicKey.slice(0, 8192);
  }
  if (hasOwnField(data, "e2eeKeySecret")) {
    if (data.e2eeKeySecret == null || data.e2eeKeySecret === "") {
      update.e2eeKeySecret = FieldValue.delete();
    } else {
      throw new DbApiError(
        400,
        "Server-stored E2EE key secrets are not allowed.",
        "invalid_payload"
      );
    }
  }
  if (hasOwnField(data, "e2eePrivateKeyBackup")) {
    if (data.e2eePrivateKeyBackup == null) {
      update.e2eePrivateKeyBackup = FieldValue.delete();
    } else {
      // Ciphertext-only recovery backup. The recovery code that decrypts it is
      // never sent to the server, so this is safe to store.
      update.e2eePrivateKeyBackup = normalizeE2EEPrivateKeyBackup(data.e2eePrivateKeyBackup, {
        strict: true,
      });
    }
  }
  if (hasOwnField(data, "e2eePasskeyBackup")) {
    if (data.e2eePasskeyBackup == null) {
      update.e2eePasskeyBackup = FieldValue.delete();
    } else {
      // Ciphertext-only passkey backup. The PRF-derived secret that decrypts it
      // lives in the device authenticator and never reaches the server.
      update.e2eePasskeyBackup = normalizeE2EEPasskeyBackup(data.e2eePasskeyBackup, {
        strict: true,
      });
    }
  }

  if (hasOwnField(data, "displayCar")) {
    const normalizedDisplayCar = normalizeDisplayCar(data.displayCar);
    if (normalizedDisplayCar === null) {
      update.displayCar = FieldValue.delete();
    } else if (normalizedDisplayCar) {
      update.displayCar = normalizedDisplayCar;
    }
  }

  if (isRecord(data.notificationSettings)) {
    const ns = data.notificationSettings;
    update.notificationSettings = {
      likes: typeof ns.likes === "boolean" ? ns.likes : true,
      comments: typeof ns.comments === "boolean" ? ns.comments : true,
      follows: typeof ns.follows === "boolean" ? ns.follows : true,
      events: typeof ns.events === "boolean" ? ns.events : true,
      messages: typeof ns.messages === "boolean" ? ns.messages : true,
      email: typeof ns.email === "boolean" ? ns.email : false,
    };
  }

  if (isRecord(data.privacySettings)) {
    const ps = data.privacySettings;
    const changes: Record<string, boolean> = {};
    for (const key of ["profilePublic", "showLocation", "showEmail", "allowDMs", "sendReadReceipts"]) {
      if (typeof ps[key] === "boolean") changes[key] = ps[key];
    }
    if (Object.keys(changes).length) update.privacySettings = changes;
  }

  if (!existing.exists) {
    const joinedAtCandidate = data.joinedAt;
    if (joinedAtCandidate instanceof Date) {
      update.joinedAt = joinedAtCandidate;
    } else if (typeof joinedAtCandidate === "string" || typeof joinedAtCandidate === "number") {
      update.joinedAt = toDate(joinedAtCandidate);
    } else {
      update.joinedAt = FieldValue.serverTimestamp();
    }

    update.carsCount = 0;
    update.followersCount = 0;
    update.followingCount = 0;
  }

  if (writesLegacyRecoveryMaterial || writesPublicKey) {
    // PIN enrollment/lockout owns the only server-side recovery material and
    // the published message key. Read both documents in the same transaction
    // as this profile write so stale tabs cannot restore legacy backups or
    // overwrite the key after enrollment.
    await db.runTransaction(async (tx) => {
      const [currentUser, recovery] = await Promise.all([
        tx.get(userRef),
        tx.get(db.collection("messagePinEscrows").doc(uid)),
      ]);
      const recoveryStatus = recovery.data()?.status;
      if (recoveryStatus === "active" || recoveryStatus === "locked") {
        if (writesLegacyRecoveryMaterial) {
          throw new DbApiError(
            409,
            "Legacy message recovery backups are unavailable after PIN escrow enrollment.",
            "message_pin_owns_recovery"
          );
        }
        const currentPublicKey = currentUser.data()?.e2eePublicKey;
        if (
          typeof currentPublicKey === "string" &&
          currentPublicKey &&
          currentPublicKey !== update.e2eePublicKey
        ) {
          throw new DbApiError(
            409,
            "The account's published message key cannot be replaced after PIN escrow enrollment.",
            "message_pin_owns_key"
          );
        }
      }
      tx.set(userRef, update, { merge: true });
    });
  } else {
    await userRef.set(update, { merge: true });
  }
  return { ok: true };
}

type ProfileReferencePatch = {
  displayName?: string;
  photoURL?: string;
  displayCar?: User["displayCar"] | null;
};

async function opSyncUserProfileReferences(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ updated: number }> {
  const uid = requireDocId(payload.uid, "uid");
  assertSameUser(uid, authUid);

  const patchRaw = requireRecord(payload.patch, "patch");
  const patch: ProfileReferencePatch = {
    ...(typeof patchRaw.displayName === "string" ? { displayName: patchRaw.displayName } : {}),
    ...(typeof patchRaw.photoURL === "string" ? { photoURL: patchRaw.photoURL } : {}),
    ...(hasOwnField(patchRaw, "displayCar")
      ? { displayCar: normalizeDisplayCar(patchRaw.displayCar) ?? null }
      : {}),
  };

  const hasDisplayName = typeof patch.displayName === "string";
  const hasPhotoURL = typeof patch.photoURL === "string";
  const hasDisplayCar = hasOwnField(patch, "displayCar");

  if (!hasDisplayName && !hasPhotoURL && !hasDisplayCar) {
    return { updated: 0 };
  }

  const updates: Array<{ ref: DocumentReference<DocumentData>; data: Record<string, unknown> }> = [];
  const queueUpdate = (ref: DocumentReference<DocumentData>, data: Record<string, unknown>) => {
    if (Object.keys(data).length === 0) return;
    updates.push({ ref, data });
  };

  const flairValue =
    hasDisplayCar && patch.displayCar
      ? {
          make: patch.displayCar.make,
          model: patch.displayCar.model,
          year: patch.displayCar.year,
          ...(patch.displayCar.carId ? { carId: patch.displayCar.carId } : {}),
        }
      : null;

  const [
    postsSnap,
    carsSnap,
    commentsSnap,
    followerRows,
    followedRows,
    likesSnap,
    notificationsSnap,
    conversationSnap,
    rsvpSnap,
  ] = await Promise.all([
    runSafeQuery("posts", () => db.collection("posts").where("authorId", "==", uid).get()),
    runSafeQuery("cars", () => db.collection("cars").where("ownerId", "==", uid).get()),
    runSafeQuery("comments", () => db.collectionGroup("comments").where("authorId", "==", uid).get()),
    runSafeQuery("follows (as follower)", () => db.collection("follows").where("followerId", "==", uid).get()),
    runSafeQuery("follows (as followed)", () => db.collection("follows").where("followedId", "==", uid).get()),
    runSafeQuery("likes", () => db.collectionGroup("likes").where("userId", "==", uid).get()),
    runSafeQuery("notifications", () => db.collection("notifications").where("actorId", "==", uid).get()),
    runSafeQuery("conversations", () => db.collection("conversations").where("participants", "array-contains", uid).get()),
    runSafeQuery("event RSVPs", () => db.collectionGroup("rsvps").where("userId", "==", uid).get()),
  ]);

  if (postsSnap) {
    for (const row of postsSnap.docs) {
      const updateData: Record<string, unknown> = {};
      if (hasDisplayName) updateData.authorName = patch.displayName || "User";
      if (hasPhotoURL) updateData.authorPhoto = patch.photoURL || "";
      // NOTE: Do NOT overwrite post carTag here. Post carTag represents the car
      // the post is about (set at post creation time), not the author's flair.
      queueUpdate(row.ref, updateData);
    }
  }

  if (carsSnap) {
    for (const row of carsSnap.docs) {
      const updateData: Record<string, unknown> = {};
      if (hasDisplayName) updateData.ownerName = patch.displayName || "User";
      if (hasPhotoURL) updateData.ownerPhoto = patch.photoURL || "";
      queueUpdate(row.ref, updateData);
    }
  }

  if (commentsSnap) {
    for (const row of commentsSnap.docs) {
      const updateData: Record<string, unknown> = {};
      if (hasDisplayName) updateData.authorName = patch.displayName || "User";
      if (hasPhotoURL) updateData.authorPhoto = patch.photoURL || "";
      if (hasDisplayCar) {
        updateData.authorCarTag = flairValue ? flairValue : FieldValue.delete();
      }
      queueUpdate(row.ref, updateData);
    }
  }

  if (followerRows) {
    for (const row of followerRows.docs) {
      const updateData: Record<string, unknown> = {};
      if (hasDisplayName) updateData.followerName = patch.displayName || "User";
      if (hasPhotoURL) updateData.followerPhoto = patch.photoURL || "";
      queueUpdate(row.ref, updateData);
    }
  }

  if (followedRows) {
    for (const row of followedRows.docs) {
      const updateData: Record<string, unknown> = {};
      if (hasDisplayName) updateData.followedName = patch.displayName || "User";
      if (hasPhotoURL) updateData.followedPhoto = patch.photoURL || "";
      queueUpdate(row.ref, updateData);
    }
  }

  if (likesSnap) {
    for (const row of likesSnap.docs) {
      const updateData: Record<string, unknown> = {};
      if (hasDisplayName) updateData.userName = patch.displayName || "User";
      if (hasPhotoURL) updateData.userPhoto = patch.photoURL || "";
      queueUpdate(row.ref, updateData);
    }
  }

  if (notificationsSnap) {
    for (const row of notificationsSnap.docs) {
      const updateData: Record<string, unknown> = {};
      if (hasDisplayName) updateData.actorName = patch.displayName || "User";
      if (hasPhotoURL) updateData.actorPhoto = patch.photoURL || "";
      queueUpdate(row.ref, updateData);
    }
  }

  if (conversationSnap) {
    for (const row of conversationSnap.docs) {
      const updateData: Record<string, unknown> = {};
      if (hasDisplayName) updateData[`participantNames.${uid}`] = patch.displayName || "User";
      if (hasPhotoURL) updateData[`participantPhotos.${uid}`] = patch.photoURL || "";
      queueUpdate(row.ref, updateData);
    }
  }

  if (rsvpSnap) {
    for (const row of rsvpSnap.docs) {
      const updateData: Record<string, unknown> = {};
      if (hasDisplayName) updateData.userName = patch.displayName || "User";
      if (hasPhotoURL) updateData.userPhoto = patch.photoURL || "";
      queueUpdate(row.ref, updateData);
    }
  }

  await commitUpdatesInChunks(db, updates);
  return { updated: updates.length };
}

async function opClearUserDisplayCar(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ ok: true }> {
  const uid = requireDocId(payload.uid, "uid");
  assertSameUser(uid, authUid);
  await db.collection("users").doc(uid).update({
    displayCar: FieldValue.delete(),
  });
  return { ok: true };
}

async function opToggleFollow(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ following: boolean }> {
  const currentUserId = requireDocId(payload.currentUserId, "currentUserId");
  const targetUserId = requireDocId(payload.targetUserId, "targetUserId");
  assertSameUser(currentUserId, authUid);

  if (currentUserId === targetUserId) {
    throw new DbApiError(400, "You cannot follow yourself", "invalid_payload");
  }

  const meta = requireRecord(payload.meta, "meta");
  const followerName = requireString(meta.followerName, "meta.followerName", { min: 1, max: 120 });
  const followerPhoto = optionalString(meta.followerPhoto, 2048) || "";
  const followedName = requireString(meta.followedName, "meta.followedName", { min: 1, max: 120 });
  const followedPhoto = optionalString(meta.followedPhoto, 2048) || "";

  const followRef = db.collection("follows").doc(`${currentUserId}_${targetUserId}`);
  const currentUserRef = db.collection("users").doc(currentUserId);
  const targetUserRef = db.collection("users").doc(targetUserId);

  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(followRef);

    if (snap.exists) {
      tx.delete(followRef);
      tx.update(currentUserRef, { followingCount: FieldValue.increment(-1) });
      tx.update(targetUserRef, { followersCount: FieldValue.increment(-1) });
      return { following: false };
    }

    tx.set(followRef, {
      followerId: currentUserId,
      followedId: targetUserId,
      followerName,
      followerPhoto,
      followedName,
      followedPhoto,
      createdAt: FieldValue.serverTimestamp(),
    });
    tx.update(currentUserRef, { followingCount: FieldValue.increment(1) });
    tx.update(targetUserRef, { followersCount: FieldValue.increment(1) });
    return { following: true };
  });

  return result;
}

async function opCheckFollowing(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ following: boolean }> {
  const currentUserId = requireDocId(payload.currentUserId, "currentUserId");
  const targetUserId = requireDocId(payload.targetUserId, "targetUserId");
  assertSameUser(currentUserId, authUid);

  const followRef = db.collection("follows").doc(`${currentUserId}_${targetUserId}`);
  const snap = await followRef.get();
  return { following: snap.exists };
}

async function opListFollowers(db: Firestore, payload: RecordValue): Promise<{ rows: FollowRelation[] }> {
  const userId = requireDocId(payload.userId, "userId");
  const snap = await db.collection("follows").where("followedId", "==", userId).get();
  const rows = snap.docs.map(mapFollow).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return { rows };
}

async function opListFollowing(db: Firestore, payload: RecordValue): Promise<{ rows: FollowRelation[] }> {
  const userId = requireDocId(payload.userId, "userId");
  const snap = await db.collection("follows").where("followerId", "==", userId).get();
  const rows = snap.docs.map(mapFollow).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return { rows };
}

async function opGetFollowCounts(db: Firestore): Promise<{ counts: Record<string, { followers: number; following: number }> }> {
  // Read counts from user documents instead of scanning the entire follows collection.
  const usersSnap = await db.collection("users").select("followersCount", "followingCount").get();
  const counts: Record<string, { followers: number; following: number }> = {};

  for (const doc of usersSnap.docs) {
    const data = doc.data();
    counts[doc.id] = {
      followers: typeof data.followersCount === "number" ? data.followersCount : 0,
      following: typeof data.followingCount === "number" ? data.followingCount : 0,
    };
  }

  return { counts };
}

async function opListConversations(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ conversations: Conversation[] }> {
  const userId = requireDocId(payload.userId, "userId");
  assertSameUser(userId, authUid);

  const snap = await db
    .collection("conversations")
    .where("participants", "array-contains", userId)
    .orderBy("lastMessageTime", "desc")
    .get();

  return {
    conversations: snap.docs.map((doc) => mapConversation(doc, userId)),
  };
}

async function opListMessages(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ messages: DirectMessage[] }> {
  const conversationId = requireDocId(payload.conversationId, "conversationId");
  const conversation = await requireConversationParticipant(db, conversationId, authUid);
  const peerId = (conversation.participants as string[]).find(id => id !== authUid);
  const peerDelivery = peerId ? deliveredThrough(conversation, peerId) : "";

  const snap = await db
    .collection("conversations")
    .doc(conversationId)
    .collection("messages")
    .orderBy("timestamp", "asc")
    .get();

  return {
    messages: snap.docs.map((doc) => mapMessage(doc, conversationId, authUid, peerDelivery)),
  };
}

async function opSendMessage(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ id: string }> {
  const conversationId = requireDocId(payload.conversationId, "conversationId");
  const senderId = requireDocId(payload.senderId, "senderId");
  assertSameUser(senderId, authUid);

  const data = requireRecord(payload.payload, "payload");
  const plainContent = optionalString(data.content, MAX_MESSAGE_CONTENT) || "";
  const encryptedPayload = isRecord(data.encryptedPayload)
    ? {
        ciphertext: requireString(data.encryptedPayload.ciphertext, "payload.encryptedPayload.ciphertext", {
          min: 1,
          max: 20000,
        }),
        iv: requireString(data.encryptedPayload.iv, "payload.encryptedPayload.iv", {
          min: 1,
          max: 4096,
        }),
        senderPublicKey: requireString(
          data.encryptedPayload.senderPublicKey,
          "payload.encryptedPayload.senderPublicKey",
          { min: 1, max: 8192 }
        ),
        recipientPublicKey: requireString(
          data.encryptedPayload.recipientPublicKey,
          "payload.encryptedPayload.recipientPublicKey",
          { min: 1, max: 8192 }
        ),
      }
    : undefined;

  const attachmentUrl = optionalString(data.attachmentUrl, 2048);
  const attachmentType = data.attachmentType === "image" ? "image" : undefined;
  const previewText = encryptedPayload
    ? "Encrypted message"
    : plainContent.slice(0, 500) || "Sent an image";

  if (!plainContent && !encryptedPayload && !attachmentUrl) {
    throw new DbApiError(400, "Message content is required", "invalid_payload");
  }

  const convoRef = db.collection("conversations").doc(conversationId);
  let messageId = "";

  await db.runTransaction(async (tx) => {
    const convoSnap = await tx.get(convoRef);
    if (!convoSnap.exists) {
      throw new DbApiError(404, "Conversation not found", "not_found");
    }

    const convoData = convoSnap.data() as RecordValue;
    const participants = Array.isArray(convoData.participants)
      ? (convoData.participants as unknown[]).filter((value): value is string => typeof value === "string")
      : [];

    if (!participants.includes(senderId)) {
      throw new DbApiError(403, "You are not a participant in this conversation", "forbidden");
    }

    for (const participantId of participants) {
      if (participantId === senderId) continue;
      const recipient = await tx.get(db.collection("users").doc(participantId));
      if (!acceptsDirectMessages(recipient.data())) {
        throw new DbApiError(403, "The recipient has turned off direct messages", "forbidden");
      }
      // Enrollment publishes the key in a transaction. Recheck both profiles
      // before committing standard text from a client with an older view.
      if (plainContent && !encryptedPayload && recipient.data()?.e2eePublicKey) {
        const sender = await tx.get(db.collection("users").doc(senderId));
        if (sender.data()?.e2eePublicKey) {
          throw new DbApiError(409, "Encryption is now enabled for this conversation. Try sending again.", "message_encryption_required");
        }
      }
    }

    const messageRef = convoRef.collection("messages").doc();
    messageId = messageRef.id;

    tx.set(messageRef, {
      senderId,
      content: encryptedPayload ? "" : plainContent,
      encrypted: Boolean(encryptedPayload),
      ...(encryptedPayload
        ? {
            ciphertext: encryptedPayload.ciphertext,
            iv: encryptedPayload.iv,
            senderPublicKey: encryptedPayload.senderPublicKey,
            recipientPublicKey: encryptedPayload.recipientPublicKey,
          }
        : {}),
      ...(attachmentUrl ? { attachmentUrl } : {}),
      ...(attachmentType ? { attachmentType } : {}),
      timestamp: FieldValue.serverTimestamp(),
    });

    const unreadCounts = isRecord(convoData.unreadCounts)
      ? ({ ...convoData.unreadCounts } as Record<string, unknown>)
      : {};

    for (const participantId of participants) {
      if (participantId === senderId) {
        unreadCounts[participantId] = 0;
      } else {
        const currentUnread = typeof unreadCounts[participantId] === "number"
          ? Number(unreadCounts[participantId])
          : 0;
        unreadCounts[participantId] = currentUnread + 1;
      }
    }

    tx.update(convoRef, {
      lastMessage: previewText,
      lastMessageEncrypted: Boolean(encryptedPayload),
      lastMessageTime: FieldValue.serverTimestamp(),
      unreadCounts,
    });
  });

  return { id: messageId };
}

async function opAcknowledgeMessageDeliveries(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ ok: true }> {
  assertSameUser(requireDocId(payload.userId, "userId"), authUid);
  if (!Array.isArray(payload.deliveries) || payload.deliveries.length > MESSAGE_RECEIPT_BATCH_SIZE) {
    throw new DbApiError(400, "Invalid delivery batch", "invalid_payload");
  }
  const deliveries = new Map<string, string>();
  for (const value of payload.deliveries) {
    const delivery = requireRecord(value, "delivery");
    const conversationId = requireDocId(delivery.conversationId, "conversationId");
    const token = requireString(delivery.token, "token", { max: 22 });
    if (!/^\d{12}\.\d{9}$/.test(token)) {
      throw new DbApiError(400, "Invalid delivery timestamp", "invalid_payload");
    }
    if (token > (deliveries.get(conversationId) ?? "")) deliveries.set(conversationId, token);
  }

  if (!deliveries.size) return { ok: true };
  const refs = [...deliveries.keys()].map(id => db.collection("conversations").doc(id));
  await db.runTransaction(async tx => {
    const snapshots = await tx.getAll(...refs);
    for (const snap of snapshots) {
      const data = snap.data();
      if (!data) continue;
      assertConversationParticipant(data, authUid);
      // Older acknowledgments can confirm their own messages even if a newer send has committed.
      const token = deliveries.get(snap.id)!;
      if (!data.lastMessage || token > messageTimeKey(data.lastMessageTime) || token <= deliveredThrough(data, authUid)) continue;
      tx.update(snap.ref, {
        deliveredThrough: { ...data.deliveredThrough, [authUid]: token },
      });
    }
  });
  return { ok: true };
}

async function opMarkConversationRead(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ ok: true }> {
  const conversationId = requireDocId(payload.conversationId, "conversationId");
  const userId = requireDocId(payload.userId, "userId");
  assertSameUser(userId, authUid);

  const ids = payload.messageIds === undefined ? undefined : [...new Set(
    requireStringArray(payload.messageIds, "messageIds", { maxItems: MESSAGE_RECEIPT_BATCH_SIZE, maxLen: 200 })
      .map(id => requireDocId(id, "messageId"))
  )];
  const convoRef = db.collection("conversations").doc(conversationId);
  await db.runTransaction(async tx => {
    const convo = (await tx.get(convoRef)).data();
    if (!convo) return;
    assertConversationParticipant(convo, userId);

    // Older clients clear their own badge without identifying any displayed messages.
    let sawLatest = ids === undefined;
    if (ids?.length) {
      const [profile, ...messages] = await tx.getAll(
        db.collection("users").doc(userId),
        ...ids.map(id => convoRef.collection("messages").doc(id))
      );
      const share = profile.data()?.privacySettings?.sendReadReceipts === true;
      const latest = messageTimeKey(convo.lastMessageTime);
      for (const message of messages) {
        const data = message.data();
        if (!data || data.senderId === userId || !convo.participants.includes(data.senderId)) continue;
        if (latest && messageTimeKey(data.timestamp) === latest) sawLatest = true;
        // Commit the decision at first view. Enabling sharing later cannot disclose a private read.
        if (typeof data.readReceiptShared !== "boolean") tx.update(message.ref, { readReceiptShared: share });
      }
    }
    if (sawLatest && convo.unreadCounts?.[userId] > 0) {
      tx.update(convoRef, { unreadCounts: { ...convo.unreadCounts, [userId]: 0 } });
    }
  });

  return { ok: true };
}

async function opGetOrCreateConversation(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ conversationId: string }> {
  const userId = requireDocId(payload.userId, "userId");
  assertSameUser(userId, authUid);

  const userName = requireString(payload.userName, "userName", { min: 1, max: 120 });
  const userPhoto = optionalString(payload.userPhoto, 2048) || "";

  const otherId = requireDocId(payload.otherId, "otherId");
  if (otherId === userId) {
    throw new DbApiError(400, "Cannot create a conversation with yourself", "invalid_payload");
  }

  const otherName = requireString(payload.otherName, "otherName", { min: 1, max: 120 });
  const otherPhoto = optionalString(payload.otherPhoto, 2048) || "";

  // Use a deterministic lock document to prevent duplicate conversations.
  // Sort IDs so both users get the same lock key.
  const sortedIds = [userId, otherId].sort();
  const lockDocId = `${sortedIds[0]}_${sortedIds[1]}`;
  const lockRef = db.collection("conversationLocks").doc(lockDocId);

  return db.runTransaction(async (tx) => {
    // Read the lock doc to see if a conversation ID is already recorded.
    const lockSnap = await tx.get(lockRef);
    if (lockSnap.exists) {
      const lockData = lockSnap.data();
      if (lockData && typeof lockData.conversationId === "string") {
        return { conversationId: lockData.conversationId };
      }
    }

    // Fall back to querying for existing conversation (outside transaction read).
    const existingSnap = await db
      .collection("conversations")
      .where("participants", "array-contains", userId)
      .get();

    const existing = existingSnap.docs.find((doc) => {
      const data = doc.data();
      const participants = Array.isArray(data.participants)
        ? (data.participants as unknown[]).filter((value): value is string => typeof value === "string")
        : [];
      return participants.includes(otherId);
    });

    if (existing) {
      // Record in lock doc for future lookups.
      tx.set(lockRef, { conversationId: existing.id });
      return { conversationId: existing.id };
    }

    const recipient = await tx.get(db.collection("users").doc(otherId));
    if (!acceptsDirectMessages(recipient.data())) {
      throw new DbApiError(403, "The recipient has turned off direct messages", "forbidden");
    }

    const newRef = db.collection("conversations").doc();
    tx.set(newRef, {
      participants: [userId, otherId],
      participantNames: { [userId]: userName, [otherId]: otherName },
      participantPhotos: { [userId]: userPhoto, [otherId]: otherPhoto },
      lastMessage: "",
      lastMessageTime: FieldValue.serverTimestamp(),
      unreadCounts: { [userId]: 0, [otherId]: 0 },
    });
    tx.set(lockRef, { conversationId: newRef.id });

    return { conversationId: newRef.id };
  });
}

async function opGetConversation(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{
  conversation: {
    id: string;
    participants: string[];
    participantNames: Record<string, string>;
    participantPhotos: Record<string, string>;
  } | null;
}> {
  const conversationId = requireDocId(payload.conversationId, "conversationId");
  const snap = await db.collection("conversations").doc(conversationId).get();

  if (!snap.exists) {
    return { conversation: null };
  }

  const data = snap.data() as RecordValue;
  const participants = Array.isArray(data.participants)
    ? (data.participants as unknown[]).filter((value): value is string => typeof value === "string")
    : [];

  if (!participants.includes(authUid)) {
    throw new DbApiError(403, "You are not a participant in this conversation", "forbidden");
  }

  const participantNames = isRecord(data.participantNames)
    ? Object.entries(data.participantNames).reduce<Record<string, string>>((acc, [key, value]) => {
        if (typeof value === "string") acc[key] = value;
        return acc;
      }, {})
    : {};

  const participantPhotos = isRecord(data.participantPhotos)
    ? Object.entries(data.participantPhotos).reduce<Record<string, string>>((acc, [key, value]) => {
        if (typeof value === "string") acc[key] = value;
        return acc;
      }, {})
    : {};

  return {
    conversation: {
      id: snap.id,
      participants,
      participantNames,
      participantPhotos,
    },
  };
}

async function readCallForParticipant(
  db: Firestore,
  authUid: string,
  callId: string
): Promise<{ parsed: ParsedCallRef; call: CallSession | null; convoData?: RecordValue }> {
  const parsed = parseCallRef(callId);
  if (parsed.mode === "global") {
    const callSnap = await db.collection("calls").doc(parsed.callId).get();
    if (!callSnap.exists) {
      return { parsed, call: null };
    }
    const call = mapCall(callSnap);
    if (call.callerId !== authUid && call.calleeId !== authUid) {
      throw new DbApiError(403, "You are not part of this call", "forbidden");
    }
    return { parsed, call };
  }

  const convoSnap = await db.collection("conversations").doc(parsed.conversationId).get();
  if (!convoSnap.exists) {
    return { parsed, call: null };
  }
  const data = convoSnap.data() as RecordValue;
  const participants = Array.isArray(data.participants)
    ? (data.participants as unknown[]).filter((value): value is string => typeof value === "string")
    : [];
  if (!participants.includes(authUid)) {
    throw new DbApiError(403, "You are not part of this call", "forbidden");
  }

  const call = mapConversationCall(parsed.conversationId, data);
  if (!call) {
    return { parsed, call: null, convoData: data };
  }
  const parsedCurrent = parseCallRef(call.id);
  if (parsedCurrent.mode !== "conversation" || parsedCurrent.callId !== parsed.callId) {
    return { parsed, call: null, convoData: data };
  }

  return { parsed, call, convoData: data };
}

async function opCreateCallOffer(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ callId: string }> {
  const input = requireRecord(payload.input, "input");

  const conversationId = requireDocId(input.conversationId, "input.conversationId");
  const callerId = requireDocId(input.callerId, "input.callerId");
  const calleeId = requireDocId(input.calleeId, "input.calleeId");
  const typeRaw = requireString(input.type, "input.type", { min: 1, max: 10 });
  const type = typeRaw === "video" ? "video" : "audio";
  assertSameUser(callerId, authUid);

  const convoData = await requireConversationParticipant(db, conversationId, authUid);
  const participants = Array.isArray(convoData.participants)
    ? (convoData.participants as unknown[]).filter((value): value is string => typeof value === "string")
    : [];

  if (!participants.includes(calleeId)) {
    throw new DbApiError(400, "calleeId is not in the conversation", "invalid_payload");
  }

  const offerRaw = requireRecord(input.offer, "input.offer");
  const offer = normalizeSessionDescription({
    type: requireString(offerRaw.type, "input.offer.type", { min: 1, max: 20 }) as RTCSdpType,
    // SDP must keep exact line endings; trimming can corrupt parse in strict browsers.
    sdp: optionalVerbatimString(offerRaw.sdp, 200000),
  });

  const ref = await db.collection("calls").add({
    conversationId,
    callerId,
    calleeId,
    type,
    status: "ringing",
    offer,
    createdAt: FieldValue.serverTimestamp(),
  });

  return { callId: ref.id };
}

async function opAnswerCall(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ ok: true }> {
  const callId = requireString(payload.callId, "callId", { min: 1, max: 300 });
  const answerRaw = requireRecord(payload.answer, "answer");
  const answer = normalizeSessionDescription({
    type: requireString(answerRaw.type, "answer.type", { min: 1, max: 20 }) as RTCSdpType,
    // SDP must keep exact line endings; trimming can corrupt parse in strict browsers.
    sdp: optionalVerbatimString(answerRaw.sdp, 200000),
  });

  const { parsed, call } = await readCallForParticipant(db, authUid, callId);

  if (!call) {
    throw new DbApiError(404, "Call not found", "not_found");
  }

  if (parsed.mode === "global") {
    await db.collection("calls").doc(parsed.callId).update({
      answer,
      status: "active",
      answeredAt: FieldValue.serverTimestamp(),
    });
    return { ok: true };
  }

  const convoRef = db.collection("conversations").doc(parsed.conversationId);
  await convoRef.update({
    "activeCall.answer": answer,
    "activeCall.status": "active",
    "activeCall.answeredAt": FieldValue.serverTimestamp(),
  });
  return { ok: true };
}

async function opEndCall(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ ok: true }> {
  const callId = requireString(payload.callId, "callId", { min: 1, max: 300 });
  const endedBy = requireDocId(payload.endedBy, "endedBy");
  assertSameUser(endedBy, authUid);

  const statusRaw = optionalString(payload.status, 20) || "ended";
  const status = statusRaw === "declined" ? "declined" : "ended";

  const { parsed, call } = await readCallForParticipant(db, authUid, callId);
  if (!call) {
    return { ok: true };
  }

  if (parsed.mode === "global") {
    await db.collection("calls").doc(parsed.callId).update({
      status,
      endedBy,
      endedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true };
  }

  const convoRef = db.collection("conversations").doc(parsed.conversationId);
  await convoRef.update({
    "activeCall.status": status,
    "activeCall.endedBy": endedBy,
    "activeCall.endedAt": FieldValue.serverTimestamp(),
  });
  return { ok: true };
}

async function opGetCall(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ call: CallSession | null }> {
  const callId = requireString(payload.callId, "callId", { min: 1, max: 300 });
  const { call } = await readCallForParticipant(db, authUid, callId);
  return { call };
}

async function opListIncomingCalls(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ calls: CallSession[] }> {
  const userId = requireDocId(payload.userId, "userId");
  assertSameUser(userId, authUid);

  const globalSnap = await db.collection("calls").where("calleeId", "==", userId).get();
  const globalCalls = globalSnap.docs
    .map(mapCall)
    .filter((call) => call.status === "ringing");

  const convoSnap = await db
    .collection("conversations")
    .where("participants", "array-contains", userId)
    .get();

  const conversationCalls = convoSnap.docs
    .map((doc) => mapConversationCall(doc.id, doc.data() as RecordValue))
    .filter((call): call is CallSession => Boolean(call))
    .filter((call) => call.calleeId === userId && call.status === "ringing");

  const merged = [...globalCalls, ...conversationCalls].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
  );

  return { calls: merged };
}

async function opAddCallCandidate(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ id?: string; ok: true }> {
  const callId = requireString(payload.callId, "callId", { min: 1, max: 300 });
  const role = requireString(payload.role, "role", { min: 1, max: 20 });
  if (role !== "caller" && role !== "callee") {
    throw new DbApiError(400, "role must be caller or callee", "invalid_payload");
  }

  const candidate = requireRecord(payload.candidate, "candidate");
  const parsed = parseCallRef(callId);
  if (parsed.mode === "conversation") {
    return { ok: true };
  }

  const callSnap = await db.collection("calls").doc(parsed.callId).get();
  if (!callSnap.exists) {
    throw new DbApiError(404, "Call not found", "not_found");
  }
  const call = mapCall(callSnap);

  if (role === "caller" && call.callerId !== authUid) {
    throw new DbApiError(403, "Only the caller can write caller candidates", "forbidden");
  }
  if (role === "callee" && call.calleeId !== authUid) {
    throw new DbApiError(403, "Only the callee can write callee candidates", "forbidden");
  }

  const path = role === "caller" ? "callerCandidates" : "calleeCandidates";
  const ref = await db.collection("calls").doc(parsed.callId).collection(path).add({
    candidate,
    createdAt: FieldValue.serverTimestamp(),
  });

  return { id: ref.id, ok: true };
}

async function opListCallCandidates(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ candidates: Array<{ id: string; candidate: RTCIceCandidateInit }> }> {
  const callId = requireString(payload.callId, "callId", { min: 1, max: 300 });
  const role = requireString(payload.role, "role", { min: 1, max: 20 });
  if (role !== "caller" && role !== "callee") {
    throw new DbApiError(400, "role must be caller or callee", "invalid_payload");
  }

  const parsed = parseCallRef(callId);
  if (parsed.mode === "conversation") {
    return { candidates: [] };
  }

  const callSnap = await db.collection("calls").doc(parsed.callId).get();
  if (!callSnap.exists) {
    return { candidates: [] };
  }
  const call = mapCall(callSnap);
  if (call.callerId !== authUid && call.calleeId !== authUid) {
    throw new DbApiError(403, "You are not part of this call", "forbidden");
  }

  const path = role === "caller" ? "callerCandidates" : "calleeCandidates";
  const snap = await db
    .collection("calls")
    .doc(parsed.callId)
    .collection(path)
    .orderBy("createdAt", "asc")
    .get();

  const candidates = snap.docs
    .map((doc) => {
      const data = doc.data();
      if (!isRecord(data.candidate)) return null;
      return { id: doc.id, candidate: data.candidate as RTCIceCandidateInit };
    })
    .filter((value): value is { id: string; candidate: RTCIceCandidateInit } => Boolean(value));

  return { candidates };
}

async function opListNotifications(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ notifications: Notification[] }> {
  const userId = requireDocId(payload.userId, "userId");
  assertSameUser(userId, authUid);

  const snap = await db
    .collection("notifications")
    .where("userId", "==", userId)
    .orderBy("createdAt", "desc")
    .limit(30)
    .get();

  return { notifications: snap.docs.map(mapNotification) };
}

async function opMarkNotificationRead(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ ok: true }> {
  const notifId = requireDocId(payload.notifId, "notifId");
  const notifRef = db.collection("notifications").doc(notifId);
  const snap = await notifRef.get();

  if (!snap.exists) {
    return { ok: true };
  }

  const data = snap.data() as RecordValue;
  const ownerUserId = optionalString(data.userId, 200) || "";
  assertSameUser(ownerUserId, authUid);

  await notifRef.update({ read: true });
  return { ok: true };
}

async function opMarkAllNotificationsRead(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ updated: number }> {
  const userId = requireDocId(payload.userId, "userId");
  assertSameUser(userId, authUid);

  const snap = await db.collection("notifications").where("userId", "==", userId).get();
  const unread = snap.docs.filter((doc) => !Boolean(doc.data().read));

  if (unread.length === 0) {
    return { updated: 0 };
  }

  // Firestore batches are limited to 500 operations. Chunk accordingly.
  const BATCH_LIMIT = 500;
  for (let i = 0; i < unread.length; i += BATCH_LIMIT) {
    const chunk = unread.slice(i, i + BATCH_LIMIT);
    const batch = db.batch();
    for (const doc of chunk) {
      batch.update(doc.ref, { read: true });
    }
    await batch.commit();
  }

  return { updated: unread.length };
}

async function opCreateNotification(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ id: string | null }> {
  const notif = requireRecord(payload.notif, "notif");

  const userId = requireDocId(notif.userId, "notif.userId");
  const actorId = requireDocId(notif.actorId, "notif.actorId");
  assertSameUser(actorId, authUid);

  const type = requireString(notif.type, "notif.type", { min: 1, max: 20 });
  if (!["like", "comment", "follow", "event", "mention"].includes(type)) {
    throw new DbApiError(400, "notif.type is invalid", "invalid_payload");
  }

  const actorName = requireString(notif.actorName, "notif.actorName", { min: 1, max: 120 });
  const actorPhoto = optionalString(notif.actorPhoto, 2048) || "";
  const message = requireString(notif.message, "notif.message", { min: 1, max: 500 });
  const targetUrl = requireString(notif.targetUrl, "notif.targetUrl", { min: 1, max: 1024 });

  const setting = { like: "likes", comment: "comments", follow: "follows", event: "events", mention: "comments" } as const;
  const recipient = await db.collection("users").doc(userId).get();
  const preferences = recipient.data()?.notificationSettings;
  if (isRecord(preferences) && preferences[setting[type as keyof typeof setting]] === false) {
    return { id: null };
  }

  const ref = await db.collection("notifications").add({
    userId,
    type,
    actorName,
    actorPhoto,
    actorId,
    message,
    targetUrl,
    read: false,
    createdAt: FieldValue.serverTimestamp(),
  });

  return { id: ref.id };
}

async function opToggleBookmark(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ bookmarked: boolean }> {
  const userId = requireDocId(payload.userId, "userId");
  const postId = requireDocId(payload.postId, "postId");
  assertSameUser(userId, authUid);

  const bookmarkRef = db.collection("users").doc(userId).collection("bookmarks").doc(postId);

  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(bookmarkRef);

    if (snap.exists) {
      tx.delete(bookmarkRef);
      return { bookmarked: false };
    }

    tx.set(bookmarkRef, {
      postId,
      createdAt: FieldValue.serverTimestamp(),
    });
    return { bookmarked: true };
  });

  return result;
}

async function opCheckBookmarked(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ bookmarked: boolean }> {
  const userId = requireDocId(payload.userId, "userId");
  const postId = requireDocId(payload.postId, "postId");
  assertSameUser(userId, authUid);

  const bookmarkRef = db.collection("users").doc(userId).collection("bookmarks").doc(postId);
  const snap = await bookmarkRef.get();

  return { bookmarked: snap.exists };
}

async function opListBookmarks(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ postIds: string[] }> {
  const userId = requireDocId(payload.userId, "userId");
  assertSameUser(userId, authUid);

  const snap = await db
    .collection("users")
    .doc(userId)
    .collection("bookmarks")
    .orderBy("createdAt", "desc")
    .get();

  return { postIds: snap.docs.map((doc) => doc.id) };
}

async function opGetUserLikedPostIds(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ postIds: string[] }> {
  const userId = requireDocId(payload.userId, "userId");
  assertSameUser(userId, authUid);

  const likedPostsSnap = await db
    .collection("users")
    .doc(userId)
    .collection("likedPosts")
    .orderBy("likedAt", "desc")
    .get();
  const likedPostIds = likedPostsSnap.docs
    .map((doc) => doc.id)
    .filter((id) => DOC_SEGMENT_RE.test(id));

  if (likedPostIds.length > 0) {
    return { postIds: likedPostIds };
  }

  try {
    const likesSnap = await db.collectionGroup("likes").where("userId", "==", userId).get();
    const postIds = new Set<string>();

    for (const likeDoc of likesSnap.docs) {
      const pathParts = likeDoc.ref.path.split("/");
      if (pathParts.length >= 4 && pathParts[0] === "posts" && pathParts[2] === "likes") {
        postIds.add(pathParts[1]);
      }
    }

    return { postIds: [...postIds] };
  } catch (error) {
    if (isFirestoreFailedPrecondition(error)) {
      console.warn(
        "Skipping collectionGroup fallback for liked posts; Firestore indexes may still be building.",
        error
      );
      return { postIds: [] };
    }
    throw error;
  }
}

async function opDeletePost(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ ok: true }> {
  const postId = requireDocId(payload.postId, "postId");
  const postRef = db.collection("posts").doc(postId);
  const postSnap = await postRef.get();

  if (!postSnap.exists) {
    return { ok: true };
  }

  const post = mapPost(postSnap);
  assertSameUser(post.authorId, authUid);

  const recursiveDelete = (db as unknown as {
    recursiveDelete?: (ref: unknown) => Promise<void>;
  }).recursiveDelete;

  if (typeof recursiveDelete === "function") {
    await recursiveDelete.call(db, postRef);
    return { ok: true };
  }

  await postRef.delete();
  return { ok: true };
}

async function opDeleteCar(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ ok: true }> {
  const carId = requireDocId(payload.carId, "carId");
  const carRef = db.collection("cars").doc(carId);
  const carSnap = await carRef.get();

  if (!carSnap.exists) {
    return { ok: true };
  }

  const car = mapCar(carSnap);
  assertSameUser(car.ownerId, authUid);

  const recursiveDelete = (db as unknown as {
    recursiveDelete?: (ref: unknown) => Promise<void>;
  }).recursiveDelete;

  if (typeof recursiveDelete === "function") {
    await recursiveDelete.call(db, carRef);
    return { ok: true };
  }

  await carRef.delete();
  return { ok: true };
}

function mapSpot(doc: { id: string; data: () => DocumentData | undefined }): Spot {
  const data = doc.data() || {};
  const coords = isRecord(data.coordinates)
    ? {
        lat: typeof data.coordinates.lat === "number" ? data.coordinates.lat : 0,
        lng: typeof data.coordinates.lng === "number" ? data.coordinates.lng : 0,
      }
    : { lat: 0, lng: 0 };

  const images = Array.isArray(data.images)
    ? (data.images as unknown[]).filter((value): value is string => typeof value === "string")
    : typeof data.image === "string" && data.image
    ? [data.image]
    : [];

  return {
    id: doc.id,
    spotterId: String(data.spotterId || ""),
    spotterName: String(data.spotterName || "User"),
    spotterPhoto: String(data.spotterPhoto || ""),
    images,
    make: String(data.make || ""),
    model: String(data.model || ""),
    year: typeof data.year === "number" ? data.year : undefined,
    color: optionalString(data.color, 80),
    notes: optionalString(data.notes, 1000),
    confidence: typeof data.confidence === "number" ? data.confidence : undefined,
    locationLabel: optionalString(data.locationLabel, 200),
    coordinates: coords,
    createdAt: toDate(data.createdAt),
  };
}

async function opListSpots(
  db: Firestore,
  payload: RecordValue
): Promise<{ spots: Spot[] }> {
  const sinceMs = typeof payload.sinceMs === "number" ? payload.sinceMs : 7 * 24 * 60 * 60 * 1000;
  const limit = clampLimit(payload.limitCount, 100);
  const cutoff = new Date(Date.now() - sinceMs);

  const snap = await db
    .collection("spots")
    .where("createdAt", ">=", Timestamp.fromDate(cutoff))
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get();

  return { spots: snap.docs.map(mapSpot) };
}

async function opGetSpot(
  db: Firestore,
  payload: RecordValue
): Promise<{ spot: Spot | null }> {
  const spotId = requireDocId(payload.spotId, "spotId");
  const snap = await db.collection("spots").doc(spotId).get();
  if (!snap.exists) return { spot: null };
  return { spot: mapSpot(snap) };
}

async function opCreateSpot(
  db: Firestore,
  authUid: string,
  payload: RecordValue
): Promise<{ id: string }> {
  const spotterId = requireDocId(payload.spotterId, "spotterId");
  assertSameUser(spotterId, authUid);

  const spotterName = requireString(payload.spotterName, "spotterName", { min: 1, max: 120 });
  const spotterPhoto = optionalString(payload.spotterPhoto, 2048) || "";
  const images = requireStringArray(payload.images, "images", { maxItems: 4, maxLen: 2048 }).filter(
    Boolean
  );
  if (images.length === 0) {
    throw new DbApiError(400, "At least one image is required", "invalid_payload");
  }
  const make = requireString(payload.make, "make", { min: 1, max: 80 });
  const model = requireString(payload.model, "model", { min: 1, max: 80 });
  const year =
    payload.year != null
      ? requireNumber(payload.year, "year", { min: 1880, max: 3000 })
      : undefined;
  const color = optionalString(payload.color, 80);
  const notes = optionalString(payload.notes, 1000);
  const confidence =
    payload.confidence != null
      ? requireNumber(payload.confidence, "confidence", { min: 0, max: 1 })
      : undefined;
  const locationLabel = optionalString(payload.locationLabel, 200);

  const coords = requireRecord(payload.coordinates, "coordinates");
  const lat = requireNumber(coords.lat, "coordinates.lat", { min: -90, max: 90 });
  const lng = requireNumber(coords.lng, "coordinates.lng", { min: -180, max: 180 });

  const ref = await db.collection("spots").add({
    spotterId,
    spotterName,
    spotterPhoto,
    images,
    make,
    model,
    ...(year != null ? { year } : {}),
    ...(color ? { color } : {}),
    ...(notes ? { notes } : {}),
    ...(confidence != null ? { confidence } : {}),
    ...(locationLabel ? { locationLabel } : {}),
    coordinates: { lat, lng },
    createdAt: FieldValue.serverTimestamp(),
  });

  return { id: ref.id };
}

export async function runDbOperation(params: {
  db: Firestore;
  operation: string;
  payload: unknown;
  authUid: string;
}): Promise<unknown> {
  const { db, operation, payload, authUid } = params;
  const payloadObj = requireRecord(payload || {}, "payload");

  switch (operation) {
    case "listPosts":
      return opListPosts(db, payloadObj);
    case "getPost":
      return opGetPost(db, payloadObj);
    case "createPost":
      return opCreatePost(db, authUid, payloadObj);
    case "reportPost":
      return opReportPost(db, authUid, payloadObj);
    case "toggleLike":
      return opToggleLike(db, authUid, payloadObj);
    case "checkLiked":
      return opCheckLiked(db, authUid, payloadObj);
    case "countLikes":
      return opCountLikes(db, payloadObj);
    case "listLikes":
      return opListLikes(db, payloadObj);
    case "listComments":
      return opListComments(db, payloadObj);
    case "countComments":
      return opCountComments(db, payloadObj);
    case "addComment":
      return opAddComment(db, authUid, payloadObj);
    case "listCarComments":
      return opListCarComments(db, payloadObj);
    case "addCarComment":
      return opAddCarComment(db, authUid, payloadObj);
    case "listCars":
      return opListCars(db, payloadObj);
    case "createCar":
      return opCreateCar(db, authUid, payloadObj);
    case "updateCar":
      return opUpdateCar(db, authUid, payloadObj);
    case "getCar":
      return opGetCar(db, payloadObj);
    case "listEvents":
      return readEventPage(db, payloadObj);
    case "rsvpEvent":
      return opRsvpEvent(db, authUid, payloadObj);
    case "checkRsvp":
      return opCheckRsvp(db, authUid, payloadObj);
    case "listEventAttendees":
      return opListEventAttendees(db, payloadObj);
    case "getUser":
      return opGetUser(db, authUid, payloadObj);
    case "getAllUsers":
      return opGetAllUsers(db);
    case "listUsers":
      return opListUsers(db);
    case "createOrUpdateUser":
      return opCreateOrUpdateUser(db, authUid, payloadObj);
    case "syncUserProfileReferences":
      return opSyncUserProfileReferences(db, authUid, payloadObj);
    case "clearUserDisplayCar":
      return opClearUserDisplayCar(db, authUid, payloadObj);
    case "toggleFollow":
      return opToggleFollow(db, authUid, payloadObj);
    case "checkFollowing":
      return opCheckFollowing(db, authUid, payloadObj);
    case "listFollowers":
      return opListFollowers(db, payloadObj);
    case "listFollowing":
      return opListFollowing(db, payloadObj);
    case "getFollowCounts":
      return opGetFollowCounts(db);
    case "listConversations":
      return opListConversations(db, authUid, payloadObj);
    case "listMessages":
      return opListMessages(db, authUid, payloadObj);
    case "sendMessage":
      return opSendMessage(db, authUid, payloadObj);
    case "acknowledgeMessageDeliveries":
      return opAcknowledgeMessageDeliveries(db, authUid, payloadObj);
    case "markConversationRead":
      return opMarkConversationRead(db, authUid, payloadObj);
    case "getOrCreateConversation":
      return opGetOrCreateConversation(db, authUid, payloadObj);
    case "getConversation":
      return opGetConversation(db, authUid, payloadObj);
    case "createCallOffer":
      return opCreateCallOffer(db, authUid, payloadObj);
    case "answerCall":
      return opAnswerCall(db, authUid, payloadObj);
    case "endCall":
      return opEndCall(db, authUid, payloadObj);
    case "getCall":
      return opGetCall(db, authUid, payloadObj);
    case "listIncomingCalls":
      return opListIncomingCalls(db, authUid, payloadObj);
    case "addCallCandidate":
      return opAddCallCandidate(db, authUid, payloadObj);
    case "listCallCandidates":
      return opListCallCandidates(db, authUid, payloadObj);
    case "listNotifications":
      return opListNotifications(db, authUid, payloadObj);
    case "markNotificationRead":
      return opMarkNotificationRead(db, authUid, payloadObj);
    case "markAllNotificationsRead":
      return opMarkAllNotificationsRead(db, authUid, payloadObj);
    case "createNotification":
      return opCreateNotification(db, authUid, payloadObj);
    case "toggleBookmark":
      return opToggleBookmark(db, authUid, payloadObj);
    case "checkBookmarked":
      return opCheckBookmarked(db, authUid, payloadObj);
    case "listBookmarks":
      return opListBookmarks(db, authUid, payloadObj);
    case "getUserLikedPostIds":
      return opGetUserLikedPostIds(db, authUid, payloadObj);
    case "deletePost":
      return opDeletePost(db, authUid, payloadObj);
    case "deleteCar":
      return opDeleteCar(db, authUid, payloadObj);
    case "listSpots":
      return opListSpots(db, payloadObj);
    case "getSpot":
      return opGetSpot(db, payloadObj);
    case "createSpot":
      return opCreateSpot(db, authUid, payloadObj);
    default:
      throw new DbApiError(400, `Unsupported DB operation: ${operation}`, "unsupported_operation");
  }
}
