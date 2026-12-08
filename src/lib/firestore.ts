import { directoryFields } from "./event-directory";
import { auth } from "./firebase";
import { MESSAGE_RECEIPT_BATCH_SIZE } from "@/types";
import type {
  Post,
  Car,
  CarEvent,
  Comment,
  Conversation,
  DirectMessage,
  CallSession,
  FollowRelation,
  Notification,
  Spot,
  User,
  E2EEPrivateKeyBackup,
  E2EEPasskeyBackup,
  MessagePinBackup,
  MessagePinStatus,
  MessagePinUnlockResult,
  InteractionUser,
  EventAttendee,
} from "@/types";

export type Unsubscribe = () => void;

const POLL_DEFAULT_MS = 8000;
const POLL_FAST_MS = 2500;
const POLL_CALL_MS = 1000;
const POLL_BADGE_MS = 10_000;
const POLL_INCOMING_CALL_IDLE_MS = 8_000;
const POLL_HIDDEN_MIN_MS = 12_000;
const POLL_HIDDEN_MULTIPLIER = 4;

const CONVERSATION_CALL_PREFIX = "conv";

type DbApiResponse<T> =
  | { ok: true; data: T }
  | { ok?: false; error?: string; code?: string };

type ProfileReferencePatch = {
  displayName?: string;
  photoURL?: string;
  displayCar?: User["displayCar"] | null;
};

type UserUpdateInput = Omit<
  Partial<User>,
  "e2eePrivateKeyBackup" | "e2eePasskeyBackup" | "e2eeKeySecret" | "privacySettings"
> & {
  privacySettings?: Partial<NonNullable<User["privacySettings"]>>;
  e2eePrivateKeyBackup?: E2EEPrivateKeyBackup | null;
  e2eePasskeyBackup?: E2EEPasskeyBackup | null;
  e2eeKeySecret?: string | null;
};

type SubscriptionStrategy = "refresh" | "poll";

type PollingParams<T> = {
  intervalMs?: number;
  loader: () => Promise<T>;
  onData: (data: T) => void;
  onError?: (error: unknown) => void;
  cacheKey?: string;
  strategy?: SubscriptionStrategy;
};

type PollingSubscriber<T> = {
  onData: (data: T) => void;
  onError?: (error: unknown) => void;
};

type SharedPoller<T> = {
  cacheKey: string;
  loader: () => Promise<T>;
  intervalMs: number;
  strategy: SubscriptionStrategy;
  subscribers: Set<PollingSubscriber<T>>;
  timer: ReturnType<typeof setTimeout> | null;
  inFlight: boolean;
  needsRefresh: boolean;
  stopped: boolean;
  hasLastData: boolean;
  lastData?: T;
  run: () => void;
  onVisibilityChange?: () => void;
};

const sharedPollers = new Map<string, SharedPoller<unknown>>();
const readResultCache = new Map<string, unknown>();
const readInFlightCache = new Map<string, Promise<unknown>>();

function getPollingDelay(intervalMs: number): number {
  if (typeof document === "undefined" || !document.hidden) {
    return intervalMs;
  }
  return Math.max(intervalMs * POLL_HIDDEN_MULTIPLIER, POLL_HIDDEN_MIN_MS);
}

function getCacheScope(): string {
  const uid = auth?.currentUser?.uid;
  return uid ? `user:${uid}` : "anon";
}

function toScopedCacheKey(cacheKey: string): string {
  return `${getCacheScope()}::${cacheKey}`;
}

function stripCacheScopePrefix(cacheKey: string): string {
  const idx = cacheKey.indexOf("::");
  return idx >= 0 ? cacheKey.slice(idx + 2) : cacheKey;
}

function stableStringify(value: unknown): string {
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value === "string") return JSON.stringify(value);
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  if (typeof value === "object") {
    const row = value as Record<string, unknown>;
    const keys = Object.keys(row).sort();
    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${stableStringify(row[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(String(value));
}

function toReadCacheKey(operation: string, payload: Record<string, unknown>): string {
  return toScopedCacheKey(`read:${operation}:${stableStringify(payload)}`);
}

function matchesCachePrefixes(cacheKey: string, prefixes: string[]): boolean {
  return prefixes.some((prefix) => cacheKey === prefix || cacheKey.startsWith(prefix));
}

function invalidateScopedCacheEntries(prefixes: string[]): void {
  if (prefixes.length === 0) return;
  const scopePrefix = `${getCacheScope()}::`;

  for (const key of readResultCache.keys()) {
    if (!key.startsWith(scopePrefix)) continue;
    if (!matchesCachePrefixes(stripCacheScopePrefix(key), prefixes)) continue;
    readResultCache.delete(key);
  }

  for (const key of readInFlightCache.keys()) {
    if (!key.startsWith(scopePrefix)) continue;
    if (!matchesCachePrefixes(stripCacheScopePrefix(key), prefixes)) continue;
    readInFlightCache.delete(key);
  }

  for (const [key, poller] of sharedPollers.entries()) {
    if (!key.startsWith(scopePrefix)) continue;
    if (!matchesCachePrefixes(stripCacheScopePrefix(key), prefixes)) continue;
    if (poller.subscribers.size > 0) {
      poller.hasLastData = false;
      poller.lastData = undefined;
      if (poller.timer) {
        clearTimeout(poller.timer);
        poller.timer = null;
      }
      if (poller.inFlight) {
        poller.needsRefresh = true;
      } else {
        poller.run();
      }
      continue;
    }
    stopSharedPoller(key, poller);
  }
}

function invalidateCurrentUserCaches(prefixes: string[]): void {
  invalidateScopedCacheEntries(prefixes);
}

export function clearFirestoreClientCache(): void {
  for (const [key, poller] of sharedPollers.entries()) {
    stopSharedPoller(key, poller);
  }
  readResultCache.clear();
  readInFlightCache.clear();
}

function toDate(ts: unknown): Date {
  if (ts instanceof Date) return ts;
  if (typeof ts === "string" || typeof ts === "number") {
    const parsed = new Date(ts);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  if (ts && typeof ts === "object" && "seconds" in ts) {
    const seconds = (ts as { seconds?: unknown }).seconds;
    if (typeof seconds === "number") {
      return new Date(seconds * 1000);
    }
  }
  return new Date(0);
}

function toOptionalDisplayCar(value: unknown): User["displayCar"] | undefined {
  if (!value || typeof value !== "object") return undefined;
  const row = value as Record<string, unknown>;
  if (
    typeof row.make !== "string" ||
    typeof row.model !== "string" ||
    typeof row.year !== "number"
  ) {
    return undefined;
  }

  return {
    make: row.make,
    model: row.model,
    year: row.year,
    ...(typeof row.carId === "string" && row.carId ? { carId: row.carId } : {}),
  };
}

function mapPost(value: Record<string, unknown>): Post {
  return {
    id: String(value.id || ""),
    authorId: String(value.authorId || ""),
    authorName: String(value.authorName || "User"),
    authorPhoto: String(value.authorPhoto || ""),
    content: String(value.content || ""),
    images: Array.isArray(value.images)
      ? (value.images as unknown[]).filter((item): item is string => typeof item === "string")
      : [],
    carTag: toOptionalDisplayCar(value.carTag),
    likes: typeof value.likes === "number" ? value.likes : 0,
    comments: typeof value.comments === "number" ? value.comments : 0,
    createdAt: toDate(value.createdAt),
  };
}

function mapComment(value: Record<string, unknown>): Comment {
  return {
    id: String(value.id || ""),
    postId: String(value.postId || ""),
    authorId: String(value.authorId || ""),
    authorName: String(value.authorName || "User"),
    authorPhoto: String(value.authorPhoto || ""),
    content: String(value.content || ""),
    likes: typeof value.likes === "number" ? value.likes : 0,
    replyTo: typeof value.replyTo === "string" ? value.replyTo : undefined,
    replyToName: typeof value.replyToName === "string" ? value.replyToName : undefined,
    createdAt: toDate(value.createdAt),
    authorCarTag: toOptionalDisplayCar(value.authorCarTag),
  };
}

function mapCar(value: Record<string, unknown>): Car {
  return {
    id: String(value.id || ""),
    ownerId: String(value.ownerId || ""),
    ownerName: String(value.ownerName || "User"),
    ownerPhoto: String(value.ownerPhoto || ""),
    make: String(value.make || ""),
    model: String(value.model || ""),
    year: typeof value.year === "number" ? value.year : 0,
    color: String(value.color || ""),
    description: String(value.description || ""),
    images: Array.isArray(value.images)
      ? (value.images as unknown[]).filter((item): item is string => typeof item === "string")
      : [],
    specs: value.specs && typeof value.specs === "object" ? (value.specs as Car["specs"]) : undefined,
    mods: Array.isArray(value.mods)
      ? (value.mods as unknown[]).filter((item): item is string => typeof item === "string")
      : [],
    likes: typeof value.likes === "number" ? value.likes : 0,
    createdAt: toDate(value.createdAt),
  };
}

function mapEvent(value: Record<string, unknown>): CarEvent {
  return {
    id: String(value.id || ""),
    title: String(value.title || ""),
    description: String(value.description || ""),
    image: String(value.image || ""),
    date: toDate(value.date),
    endDate: value.endDate ? toDate(value.endDate) : undefined,
    location: String(value.location || ""),
    address: String(value.address || ""),
    ...directoryFields(value),
    organizer: String(value.organizer || ""),
    attendees: typeof value.attendees === "number" ? value.attendees : 0,
    maxAttendees: typeof value.maxAttendees === "number" ? value.maxAttendees : undefined,
    category: String(value.category || "meetup") as CarEvent["category"],
    tags: Array.isArray(value.tags)
      ? (value.tags as unknown[]).filter((item): item is string => typeof item === "string")
      : [],
  };
}

function mapUser(value: Record<string, unknown>): User {
  const notifications = value.notificationSettings as User["notificationSettings"];
  const privacy = value.privacySettings as User["privacySettings"];
  return {
    uid: String(value.uid || ""),
    displayName: String(value.displayName || ""),
    email: String(value.email || ""),
    photoURL: String(value.photoURL || ""),
    bannerURL: typeof value.bannerURL === "string" ? value.bannerURL : "",
    bio: typeof value.bio === "string" ? value.bio : "",
    location: typeof value.location === "string" ? value.location : "",
    joinedAt: toDate(value.joinedAt),
    carsCount: typeof value.carsCount === "number" ? value.carsCount : 0,
    followersCount: typeof value.followersCount === "number" ? value.followersCount : 0,
    followingCount: typeof value.followingCount === "number" ? value.followingCount : 0,
    displayCar: toOptionalDisplayCar(value.displayCar),
    e2eePublicKey: typeof value.e2eePublicKey === "string" ? value.e2eePublicKey : undefined,
    e2eePrivateKeyBackup: mapPrivateKeyBackup(value.e2eePrivateKeyBackup),
    e2eePasskeyBackup: mapPasskeyBackup(value.e2eePasskeyBackup),
    notificationSettings: notifications,
    privacySettings: privacy,
  };
}

function mapPrivateKeyBackup(value: unknown): E2EEPrivateKeyBackup | undefined {
  if (!value || typeof value !== "object") return undefined;
  const row = value as Record<string, unknown>;
  if (
    typeof row.salt !== "string" ||
    typeof row.iv !== "string" ||
    typeof row.ciphertext !== "string" ||
    typeof row.iterations !== "number" ||
    row.algorithm !== "PBKDF2-AES-GCM"
  ) {
    return undefined;
  }
  return {
    version: typeof row.version === "number" ? row.version : 1,
    algorithm: "PBKDF2-AES-GCM",
    iterations: row.iterations,
    salt: row.salt,
    iv: row.iv,
    ciphertext: row.ciphertext,
    ...(row.createdAt ? { createdAt: toDate(row.createdAt) } : {}),
    ...(row.updatedAt ? { updatedAt: toDate(row.updatedAt) } : {}),
  };
}

function mapPasskeyBackup(value: unknown): E2EEPasskeyBackup | undefined {
  if (!value || typeof value !== "object") return undefined;
  const row = value as Record<string, unknown>;
  if (
    typeof row.credentialId !== "string" ||
    typeof row.prfSalt !== "string" ||
    typeof row.iv !== "string" ||
    typeof row.ciphertext !== "string" ||
    row.algorithm !== "AES-GCM"
  ) {
    return undefined;
  }
  return {
    version: typeof row.version === "number" ? row.version : 1,
    algorithm: "AES-GCM",
    credentialId: row.credentialId,
    prfSalt: row.prfSalt,
    iv: row.iv,
    ciphertext: row.ciphertext,
    ...(row.createdAt ? { createdAt: toDate(row.createdAt) } : {}),
    ...(row.updatedAt ? { updatedAt: toDate(row.updatedAt) } : {}),
  };
}

function mapFollow(value: Record<string, unknown>): FollowRelation {
  return {
    id: String(value.id || ""),
    followerId: String(value.followerId || ""),
    followerName: String(value.followerName || "Unknown"),
    followerPhoto: String(value.followerPhoto || ""),
    followedId: String(value.followedId || ""),
    followedName: String(value.followedName || "Unknown"),
    followedPhoto: String(value.followedPhoto || ""),
    createdAt: toDate(value.createdAt),
  };
}

function mapConversation(value: Record<string, unknown>): Conversation {
  return {
    id: String(value.id || ""),
    participantId: String(value.participantId || ""),
    participantName: String(value.participantName || "Unknown"),
    participantPhoto: String(value.participantPhoto || ""),
    lastMessage: String(value.lastMessage || ""),
    lastMessageTime: toDate(value.lastMessageTime),
    unread: typeof value.unread === "number" ? value.unread : 0,
    deliveryToken: typeof value.deliveryToken === "string" ? value.deliveryToken : undefined,
  };
}

function mapMessage(value: Record<string, unknown>): DirectMessage {
  return {
    id: String(value.id || ""),
    conversationId: String(value.conversationId || ""),
    senderId: String(value.senderId || ""),
    content: String(value.content || ""),
    encrypted: Boolean(value.encrypted),
    ciphertext: typeof value.ciphertext === "string" ? value.ciphertext : undefined,
    iv: typeof value.iv === "string" ? value.iv : undefined,
    senderPublicKey: typeof value.senderPublicKey === "string" ? value.senderPublicKey : undefined,
    recipientPublicKey:
      typeof value.recipientPublicKey === "string" ? value.recipientPublicKey : undefined,
    attachmentUrl: typeof value.attachmentUrl === "string" ? value.attachmentUrl : undefined,
    attachmentType: value.attachmentType === "image" ? "image" : undefined,
    receipt: value.receipt === "read" || value.receipt === "delivered" || value.receipt === "sent"
      ? value.receipt : undefined,
    viewed: typeof value.viewed === "boolean" ? value.viewed : undefined,
    timestamp: toDate(value.timestamp),
  };
}

function mapCall(value: Record<string, unknown>): CallSession {
  return {
    id: String(value.id || ""),
    conversationId: String(value.conversationId || ""),
    callerId: String(value.callerId || ""),
    calleeId: String(value.calleeId || ""),
    type: value.type === "video" ? "video" : "audio",
    status:
      value.status === "active" || value.status === "ended" || value.status === "declined"
        ? value.status
        : "ringing",
    offer: value.offer && typeof value.offer === "object" ? (value.offer as RTCSessionDescriptionInit) : undefined,
    answer:
      value.answer && typeof value.answer === "object"
        ? (value.answer as RTCSessionDescriptionInit)
        : undefined,
    createdAt: toDate(value.createdAt),
    answeredAt: value.answeredAt ? toDate(value.answeredAt) : undefined,
    endedAt: value.endedAt ? toDate(value.endedAt) : undefined,
    endedBy: typeof value.endedBy === "string" ? value.endedBy : undefined,
  };
}

function mapNotification(value: Record<string, unknown>): Notification {
  return {
    id: String(value.id || ""),
    type:
      value.type === "like" ||
      value.type === "comment" ||
      value.type === "follow" ||
      value.type === "event" ||
      value.type === "mention"
        ? value.type
        : "event",
    actorName: String(value.actorName || "User"),
    actorPhoto: String(value.actorPhoto || ""),
    actorId: String(value.actorId || ""),
    message: String(value.message || ""),
    targetUrl: String(value.targetUrl || "/"),
    read: Boolean(value.read),
    createdAt: toDate(value.createdAt),
  };
}

function mapInteractionUser(value: Record<string, unknown>): InteractionUser {
  return {
    userId: String(value.userId || ""),
    userName: String(value.userName || "User"),
    userPhoto: String(value.userPhoto || ""),
    createdAt: toDate(value.createdAt),
  };
}

function mapEventAttendee(value: Record<string, unknown>): EventAttendee {
  return {
    userId: String(value.userId || ""),
    userName: String(value.userName || "User"),
    userPhoto: String(value.userPhoto || ""),
    createdAt: toDate(value.createdAt),
    status: value.status === "interested" ? "interested" : "going",
    guestCount: typeof value.guestCount === "number" ? value.guestCount : 0,
    carsToDisplay: Array.isArray(value.carsToDisplay)
      ? (value.carsToDisplay as unknown[]).filter((item): item is string => typeof item === "string")
      : [],
    note: typeof value.note === "string" ? value.note : undefined,
  };
}

function parseCallRef(value: string):
  | { mode: "global"; callId: string }
  | { mode: "conversation"; conversationId: string; callId: string } {
  const parts = value.split(":");
  if (parts.length === 3 && parts[0] === CONVERSATION_CALL_PREFIX) {
    return { mode: "conversation", conversationId: parts[1], callId: parts[2] };
  }
  return { mode: "global", callId: value };
}

async function getIdToken(forceRefresh = false): Promise<string> {
  if (!auth || !auth.currentUser) {
    throw new Error("Authentication is required.");
  }
  return auth.currentUser.getIdToken(forceRefresh);
}

async function callDb<T>(operation: string, payload: Record<string, unknown> = {}): Promise<T> {
  const makeRequest = async (forceRefresh = false): Promise<Response> => {
    const token = await getIdToken(forceRefresh);
    return fetch("/api/db", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
      body: JSON.stringify({ operation, payload }),
    });
  };

  let response = await makeRequest(false);
  if (response.status === 401 && auth?.currentUser) {
    response = await makeRequest(true);
  }

  let parsed: DbApiResponse<T> | null = null;
  try {
    parsed = (await response.json()) as DbApiResponse<T>;
  } catch {
    parsed = null;
  }

  if (!response.ok || !parsed || !parsed.ok) {
    const message = parsed && "error" in parsed && typeof parsed.error === "string"
      ? parsed.error
      : `DB API request failed (${response.status})`;
    throw new Error(message);
  }

  return parsed.data;
}

async function callDbReadCached<T>(
  operation: string,
  payload: Record<string, unknown> = {},
  refresh = false
): Promise<T> {
  const key = toReadCacheKey(operation, payload);

  if (!refresh && readResultCache.has(key)) {
    return readResultCache.get(key) as T;
  }

  const inFlight = readInFlightCache.get(key) as Promise<T> | undefined;
  if (inFlight) {
    return inFlight;
  }

  const request = callDb<T>(operation, payload)
    .then((data) => {
      if (readInFlightCache.get(key) === request) {
        readResultCache.set(key, data);
      }
      return data;
    })
    .finally(() => {
      if (readInFlightCache.get(key) === request) {
        readInFlightCache.delete(key);
      }
    });

  readInFlightCache.set(key, request as Promise<unknown>);
  return request;
}

function stopSharedPoller(cacheKey: string, poller: SharedPoller<unknown>): void {
  poller.stopped = true;
  if (poller.timer) {
    clearTimeout(poller.timer);
    poller.timer = null;
  }
  if (poller.onVisibilityChange && typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", poller.onVisibilityChange);
  }
  sharedPollers.delete(cacheKey);
}

function createPollingSubscription<T>(params: PollingParams<T>): Unsubscribe {
  const {
    loader,
    onData,
    onError,
    intervalMs = POLL_DEFAULT_MS,
    cacheKey,
    strategy = "refresh",
  } = params;
  const scopedCacheKey = cacheKey ? toScopedCacheKey(cacheKey) : undefined;

  const attachVisibilityListener = (target: SharedPoller<T>) => {
    if (target.onVisibilityChange || typeof document === "undefined") return;
    target.onVisibilityChange = () => {
      if (target.stopped || target.strategy !== "poll" || document.hidden) return;
      if (target.timer) {
        clearTimeout(target.timer);
        target.timer = null;
      }
      if (!target.inFlight) {
        target.timer = setTimeout(target.run, 50);
      }
    };
    document.addEventListener("visibilitychange", target.onVisibilityChange);
  };

  if (scopedCacheKey) {
    let shared = sharedPollers.get(scopedCacheKey) as SharedPoller<T> | undefined;

    if (!shared) {
      const created: SharedPoller<T> = {
        cacheKey: scopedCacheKey,
        loader,
        intervalMs,
        strategy,
        subscribers: new Set<PollingSubscriber<T>>(),
        timer: null,
        inFlight: false,
        needsRefresh: false,
        stopped: false,
        hasLastData: false,
        lastData: undefined,
        run: () => {},
      };

      const run = async () => {
        if (created.stopped || created.inFlight) return;
        created.inFlight = true;
        created.needsRefresh = false;
        try {
          const data = await created.loader();
          if (created.stopped || created.needsRefresh) return;
          created.lastData = data;
          created.hasLastData = true;
          for (const subscriber of created.subscribers) {
            subscriber.onData(data);
          }
        } catch (error) {
          if (!created.stopped && !created.needsRefresh) {
            for (const subscriber of created.subscribers) {
              subscriber.onError?.(error);
            }
          }
        } finally {
          created.inFlight = false;
          if (!created.stopped) {
            if (created.needsRefresh) {
              created.run();
            } else if (created.strategy === "poll") {
              created.timer = setTimeout(created.run, getPollingDelay(created.intervalMs));
            }
          }
        }
      };

      created.run = () => {
        void run();
      };

      if (created.strategy === "poll") {
        attachVisibilityListener(created);
      }

      sharedPollers.set(scopedCacheKey, created as SharedPoller<unknown>);
      created.run();
      shared = created;
    } else {
      shared.intervalMs = Math.min(shared.intervalMs, intervalMs);
      if (strategy === "poll" && shared.strategy !== "poll") {
        shared.strategy = "poll";
        attachVisibilityListener(shared);
        if (!shared.timer && !shared.inFlight) {
          shared.timer = setTimeout(shared.run, 50);
        }
      }
    }

    const subscriber: PollingSubscriber<T> = { onData, onError };
    shared.subscribers.add(subscriber);

    if (shared.hasLastData) {
      queueMicrotask(() => {
        const current = sharedPollers.get(scopedCacheKey) as SharedPoller<T> | undefined;
        if (!current || !current.subscribers.has(subscriber) || !current.hasLastData) return;
        subscriber.onData(current.lastData as T);
      });
    }

    return () => {
      const current = sharedPollers.get(scopedCacheKey) as SharedPoller<T> | undefined;
      if (!current) return;
      current.subscribers.delete(subscriber);
      if (current.subscribers.size > 0) return;
      // Keep refresh-mode cache in memory for this signed-in session.
      if (current.strategy === "refresh" && current.hasLastData) return;
      stopSharedPoller(scopedCacheKey, current as SharedPoller<unknown>);
    };
  }

  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight = false;
  const run = async () => {
    if (cancelled || inFlight) return;
    inFlight = true;
    try {
      const data = await loader();
      if (!cancelled) {
        onData(data);
      }
    } catch (error) {
      if (!cancelled) {
        onError?.(error);
      }
    } finally {
      inFlight = false;
      if (!cancelled && strategy === "poll") {
        timer = setTimeout(() => {
          void run();
        }, getPollingDelay(intervalMs));
      }
    }
  };

  const onVisibilityChange = () => {
    if (strategy !== "poll" || cancelled || typeof document === "undefined" || document.hidden) return;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (!inFlight) {
      timer = setTimeout(() => {
        void run();
      }, 50);
    }
  };

  if (strategy === "poll" && typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }

  void run();

  return () => {
    cancelled = true;
    if (strategy === "poll" && typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    }
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };
}

// ─── POSTS ───────────────────────────────────────────────

export function subscribePosts(
  callback: (posts: Post[]) => void,
  limitCount = 50
): Unsubscribe {
  return createPollingSubscription({
    intervalMs: POLL_DEFAULT_MS,
    cacheKey: `posts:list:${limitCount}`,
    loader: async () => {
      const result = await callDb<{ posts: Record<string, unknown>[] }>("listPosts", { limitCount });
      return result.posts.map(mapPost);
    },
    onData: callback,
  });
}

export async function getPost(postId: string): Promise<Post | null> {
  const result = await callDbReadCached<{ post: Record<string, unknown> | null }>("getPost", { postId });
  return result.post ? mapPost(result.post) : null;
}

export async function reportPost(postId: string): Promise<void> {
  await callDb("reportPost", { postId });
}

export async function createPost(post: {
  authorId: string;
  authorName: string;
  authorPhoto: string;
  content: string;
  images: string[];
  carTag?: { make: string; model: string; year: number; carId?: string };
}) {
  const result = await callDb<{ id: string }>("createPost", post as Record<string, unknown>);
  invalidateCurrentUserCaches(["posts:list:"]);
  return { id: result.id };
}

export async function toggleLike(
  collectionName: string,
  docId: string,
  userId: string,
  meta?: { userName?: string; userPhoto?: string }
): Promise<boolean> {
  const result = await callDb<{ liked: boolean }>("toggleLike", {
    collectionName,
    docId,
    userId,
    ...(meta ? { meta } : {}),
  });

  const prefixes = [
    `likes:count:${collectionName}:${docId}`,
    `likes:list:${collectionName}:${docId}:`,
    "read:checkLiked:",
  ];
  if (collectionName === "posts") {
    prefixes.push("posts:list:", "read:getPost:", "read:getUserLikedPostIds:");
  }
  if (collectionName === "cars") {
    prefixes.push("cars:list", "read:getCar:");
  }
  const postCommentsMatch = collectionName.match(/^posts\/([^/]+)\/comments$/);
  if (postCommentsMatch && postCommentsMatch[1]) {
    prefixes.push(
      `comments:list:${postCommentsMatch[1]}`,
      `comments:count:${postCommentsMatch[1]}`,
      "posts:list:"
    );
  }
  const carCommentsMatch = collectionName.match(/^cars\/([^/]+)\/comments$/);
  if (carCommentsMatch && carCommentsMatch[1]) {
    prefixes.push(`carComments:list:${carCommentsMatch[1]}`);
  }
  invalidateCurrentUserCaches(prefixes);
  return result.liked;
}

export async function checkLiked(
  collectionName: string,
  docId: string,
  userId: string
): Promise<boolean> {
  const result = await callDbReadCached<{ liked: boolean }>("checkLiked", {
    collectionName,
    docId,
    userId,
  });
  return result.liked;
}

export function subscribeLikeCount(
  collectionName: string,
  docId: string,
  callback: (count: number) => void
): Unsubscribe {
  return createPollingSubscription({
    intervalMs: POLL_FAST_MS,
    cacheKey: `likes:count:${collectionName}:${docId}`,
    loader: () => callDb<{ count: number }>("countLikes", { collectionName, docId }),
    onData: (result) => callback(result.count),
  });
}

export function subscribeLikes(
  collectionName: string,
  docId: string,
  callback: (users: InteractionUser[]) => void
): Unsubscribe {
  const limitCount = 100;
  return createPollingSubscription({
    intervalMs: POLL_DEFAULT_MS,
    cacheKey: `likes:list:${collectionName}:${docId}:${limitCount}`,
    loader: async () => {
      const result = await callDb<{ users: Record<string, unknown>[] }>("listLikes", {
        collectionName,
        docId,
        limitCount,
      });
      return result.users.map(mapInteractionUser);
    },
    onData: callback,
  });
}

// ─── COMMENTS ────────────────────────────────────────────

export function subscribeComments(
  postId: string,
  callback: (comments: Comment[]) => void
): Unsubscribe {
  return createPollingSubscription({
    intervalMs: POLL_DEFAULT_MS,
    cacheKey: `comments:list:${postId}`,
    loader: async () => {
      const result = await callDb<{ comments: Record<string, unknown>[] }>("listComments", { postId });
      return result.comments.map(mapComment);
    },
    onData: callback,
  });
}

export function subscribeCommentCount(
  postId: string,
  callback: (count: number) => void
): Unsubscribe {
  return createPollingSubscription({
    intervalMs: POLL_FAST_MS,
    cacheKey: `comments:count:${postId}`,
    loader: () => callDb<{ count: number }>("countComments", { postId }),
    onData: (result) => callback(result.count),
  });
}

export async function addComment(
  postId: string,
  comment: {
    authorId: string;
    authorName: string;
    authorPhoto: string;
    content: string;
    replyTo?: string;
    replyToName?: string;
    authorCarTag?: { make: string; model: string; year: number; carId?: string };
  }
) {
  await callDb<{ id: string }>("addComment", { postId, comment: comment as Record<string, unknown> });
  invalidateCurrentUserCaches([
    `comments:list:${postId}`,
    `comments:count:${postId}`,
    "posts:list:",
    "read:getPost:",
  ]);
}

// ─── CAR COMMENTS ───────────────────────────────────────

export function subscribeCarComments(
  carId: string,
  callback: (comments: Comment[]) => void
): Unsubscribe {
  return createPollingSubscription({
    intervalMs: POLL_DEFAULT_MS,
    cacheKey: `carComments:list:${carId}`,
    loader: async () => {
      const result = await callDb<{ comments: Record<string, unknown>[] }>("listCarComments", { carId });
      return result.comments.map(mapComment);
    },
    onData: callback,
  });
}

export async function addCarComment(
  carId: string,
  comment: {
    authorId: string;
    authorName: string;
    authorPhoto: string;
    content: string;
    replyTo?: string;
    replyToName?: string;
    authorCarTag?: { make: string; model: string; year: number; carId?: string };
  }
) {
  await callDb<{ id: string }>("addCarComment", { carId, comment: comment as Record<string, unknown> });
  invalidateCurrentUserCaches([`carComments:list:${carId}`]);
}

// ─── CARS ────────────────────────────────────────────────

export function subscribeCars(
  callback: (cars: Car[]) => void
): Unsubscribe {
  return createPollingSubscription({
    intervalMs: POLL_DEFAULT_MS,
    cacheKey: "cars:list",
    loader: async () => {
      const result = await callDb<{ cars: Record<string, unknown>[] }>("listCars");
      return result.cars.map(mapCar);
    },
    onData: callback,
  });
}

export async function createCar(car: {
  ownerId: string;
  ownerName: string;
  ownerPhoto: string;
  make: string;
  model: string;
  year: number;
  color: string;
  description: string;
  images: string[];
  specs?: Record<string, unknown>;
  mods?: string[];
}) {
  const result = await callDb<{ id: string }>("createCar", car as Record<string, unknown>);
  invalidateCurrentUserCaches(["cars:list", "users:list", "read:getUser:"]);
  return { id: result.id };
}

export async function updateCar(
  carId: string,
  data: {
    make?: string;
    model?: string;
    year?: number;
    color?: string;
    description?: string;
    images?: string[];
    specs?: Record<string, unknown> | null;
    mods?: string[] | null;
  }
): Promise<void> {
  await callDb<{ ok: true }>("updateCar", {
    carId,
    data: data as Record<string, unknown>,
  });
  invalidateCurrentUserCaches(["cars:list", "read:getCar:"]);
}

export async function getCar(carId: string): Promise<Car | null> {
  const result = await callDbReadCached<{ car: Record<string, unknown> | null }>("getCar", { carId });
  return result.car ? mapCar(result.car) : null;
}

export async function deleteCar(carId: string): Promise<void> {
  await callDb<{ ok: true }>("deleteCar", { carId });
  invalidateCurrentUserCaches(["cars:list", "read:getCar:", "users:list", "read:getUser:"]);
}

// ─── EVENTS ──────────────────────────────────────────────

export function subscribeEvents(
  callback: (events: CarEvent[]) => void,
  options: { publicOnly?: boolean; eventId?: string; onError?: (error: unknown) => void } = {}
): Unsubscribe {
  const { publicOnly, eventId, onError } = options;
  return createPollingSubscription({
    cacheKey: (eventId ? "events:detail:" + eventId : "events:list") + (publicOnly ? ":public" : ""),
    loader: async () => {
      const events = new Map<string, CarEvent>();
      let cursor: string | undefined;
      do {
        let result: { events: Record<string, unknown>[]; next?: string };
        if (publicOnly) {
          const params = new URLSearchParams();
          if (cursor) params.set("cursor", cursor);
          if (eventId) params.set("id", eventId);
          const response = await fetch("/api/events?" + params);
          if (!response.ok) throw new Error("Could not load the event directory.");
          result = await response.json();
        } else {
          result = await callDb("listEvents", { cursor, eventId });
        }
        for (const item of result.events) {
          const event = mapEvent(item);
          if (eventId && event.id !== eventId) event.redirectedFrom = eventId;
          events.set(event.id, event);
        }
        if (result.next && result.next === cursor) throw new Error("Could not load the next page of events.");
        cursor = result.next;
      } while (cursor && !eventId);
      return Array.from(events.values());
    },
    onData: callback, onError,
  });
}

export async function rsvpEvent(
  eventId: string,
  userId: string,
  data: {
    status: "going" | "interested" | "not-going";
    guestCount: number;
    carsToDisplay: string[];
    note?: string;
    userName?: string;
    userPhoto?: string;
  }
) {
  await callDb<{ attending: boolean }>("rsvpEvent", {
    eventId,
    userId,
    data: data as Record<string, unknown>,
  });
  invalidateCurrentUserCaches([
    "events:list",
    `events:detail:${eventId}`,
    `events:attendees:${eventId}`,
    "read:checkRsvp:",
  ]);
}

export async function checkRsvp(
  eventId: string,
  userId: string
): Promise<{ attending: boolean; data?: Record<string, unknown> }> {
  const result = await callDbReadCached<{ attending: boolean; data?: Record<string, unknown> }>("checkRsvp", {
    eventId,
    userId,
  });

  const responseData = result.data
    ? {
        ...result.data,
        ...(result.data.rsvpDate ? { rsvpDate: toDate(result.data.rsvpDate) } : {}),
      }
    : undefined;

  return {
    attending: result.attending,
    ...(responseData ? { data: responseData } : {}),
  };
}

export function subscribeEventAttendees(
  eventId: string,
  callback: (attendees: EventAttendee[]) => void
): Unsubscribe {
  return createPollingSubscription({
    intervalMs: POLL_DEFAULT_MS,
    cacheKey: `events:attendees:${eventId}`,
    loader: async () => {
      const result = await callDb<{ attendees: Record<string, unknown>[] }>("listEventAttendees", {
        eventId,
      });
      return result.attendees.map(mapEventAttendee);
    },
    onData: callback,
  });
}

// ─── USERS ───────────────────────────────────────────────

export async function getUser(uid: string, { refresh = false } = {}): Promise<User | null> {
  const readUser = uid === auth?.currentUser?.uid ? callDbReadCached : callDb;
  const result = await readUser<{ user: Record<string, unknown> | null }>("getUser", { uid }, refresh);
  return result.user ? mapUser(result.user) : null;
}

export async function getAllUsers(): Promise<User[]> {
  const result = await callDbReadCached<{ users: Record<string, unknown>[] }>("getAllUsers");
  return result.users.map(mapUser);
}

export function subscribeUsers(callback: (users: User[]) => void): Unsubscribe {
  return createPollingSubscription({
    intervalMs: POLL_DEFAULT_MS,
    cacheKey: "users:list",
    loader: async () => {
      const result = await callDb<{ users: Record<string, unknown>[] }>("listUsers");
      return result.users.map(mapUser);
    },
    onData: callback,
  });
}

export async function createOrUpdateUser(uid: string, data: UserUpdateInput) {
  await callDb<{ ok: true }>("createOrUpdateUser", {
    uid,
    data: data as Record<string, unknown>,
  });
  invalidateCurrentUserCaches([
    "users:list",
    "read:getUser:",
    "read:getAllUsers:",
    "posts:list:",
    "cars:list",
  ]);
}

export async function syncUserProfileReferences(uid: string, patch: ProfileReferencePatch) {
  await callDb<{ updated: number }>("syncUserProfileReferences", {
    uid,
    patch: patch as Record<string, unknown>,
  });
  invalidateCurrentUserCaches([
    "posts:list:",
    "cars:list",
    "comments:list:",
    "carComments:list:",
    "users:list",
  ]);
}

export async function clearUserDisplayCar(uid: string) {
  await callDb<{ ok: true }>("clearUserDisplayCar", { uid });
  invalidateCurrentUserCaches([
    "users:list",
    "read:getUser:",
    "posts:list:",
    "comments:list:",
    "carComments:list:",
  ]);
}

export async function toggleFollow(
  currentUserId: string,
  targetUserId: string,
  meta: {
    followerName: string;
    followerPhoto: string;
    followedName: string;
    followedPhoto: string;
  }
): Promise<boolean> {
  const result = await callDb<{ following: boolean }>("toggleFollow", {
    currentUserId,
    targetUserId,
    meta: meta as Record<string, unknown>,
  });
  invalidateCurrentUserCaches([
    `follows:followers:${targetUserId}`,
    `follows:following:${currentUserId}`,
    "follows:counts",
    "users:list",
    "read:checkFollowing:",
    "read:getUser:",
  ]);
  return result.following;
}

export async function checkFollowing(
  currentUserId: string,
  targetUserId: string
): Promise<boolean> {
  const result = await callDbReadCached<{ following: boolean }>("checkFollowing", {
    currentUserId,
    targetUserId,
  });
  return result.following;
}

export function subscribeFollowers(
  userId: string,
  callback: (relations: FollowRelation[]) => void
): Unsubscribe {
  return createPollingSubscription({
    intervalMs: POLL_DEFAULT_MS,
    cacheKey: `follows:followers:${userId}`,
    loader: async () => {
      const result = await callDb<{ rows: Record<string, unknown>[] }>("listFollowers", { userId });
      return result.rows.map(mapFollow);
    },
    onData: callback,
  });
}

export function subscribeFollowing(
  userId: string,
  callback: (relations: FollowRelation[]) => void
): Unsubscribe {
  return createPollingSubscription({
    intervalMs: POLL_DEFAULT_MS,
    cacheKey: `follows:following:${userId}`,
    loader: async () => {
      const result = await callDb<{ rows: Record<string, unknown>[] }>("listFollowing", { userId });
      return result.rows.map(mapFollow);
    },
    onData: callback,
  });
}

export function subscribeFollowCounts(
  callback: (counts: Record<string, { followers: number; following: number }>) => void
): Unsubscribe {
  return createPollingSubscription({
    intervalMs: POLL_DEFAULT_MS,
    cacheKey: "follows:counts",
    loader: () => callDb<{ counts: Record<string, { followers: number; following: number }> }>("getFollowCounts"),
    onData: (result) => callback(result.counts),
  });
}

// ─── MESSAGES ────────────────────────────────────────────

async function acknowledgeMessageDeliveries(userId: string, conversations: Conversation[]) {
  const pending = conversations.flatMap(({ id, deliveryToken }) =>
    deliveryToken ? [{ conversationId: id, token: deliveryToken }] : []
  );
  for (let i = 0; i < pending.length; i += MESSAGE_RECEIPT_BATCH_SIZE) {
    await callDb("acknowledgeMessageDeliveries", {
      userId, deliveries: pending.slice(i, i + MESSAGE_RECEIPT_BATCH_SIZE),
    });
  }
}

export function subscribeConversations(
  userId: string,
  callback: (convos: Conversation[]) => void,
  options: { intervalMs?: number } = {}
): Unsubscribe {
  const intervalMs = options.intervalMs ?? POLL_BADGE_MS;
  return createPollingSubscription({
    strategy: "poll",
    intervalMs,
    cacheKey: `messages:conversations:${userId}`,
    loader: async () => {
      const result = await callDb<{ conversations: Record<string, unknown>[] }>("listConversations", {
        userId,
      });
      const conversations = result.conversations.map(mapConversation);
      // The shared inbox poll retries outstanding deliveries on the next response.
      void acknowledgeMessageDeliveries(userId, conversations).catch(() => {});
      return conversations;
    },
    onData: callback,
  });
}

export function subscribeMessages(
  conversationId: string,
  callback: (messages: DirectMessage[]) => void
): Unsubscribe {
  return createPollingSubscription({
    strategy: "poll",
    intervalMs: POLL_FAST_MS,
    cacheKey: `messages:list:${conversationId}`,
    loader: async () => {
      const result = await callDb<{ messages: Record<string, unknown>[] }>("listMessages", {
        conversationId,
      });
      return result.messages.map(mapMessage);
    },
    onData: callback,
  });
}

export async function sendMessage(
  conversationId: string,
  senderId: string,
  payload: {
    content?: string;
    encryptedPayload?: {
      ciphertext: string;
      iv: string;
      senderPublicKey: string;
      recipientPublicKey: string;
    };
    attachmentUrl?: string;
    attachmentType?: "image";
  }
) {
  await callDb<{ id: string }>("sendMessage", {
    conversationId,
    senderId,
    payload: payload as Record<string, unknown>,
  });
  invalidateCurrentUserCaches([`messages:list:${conversationId}`, "messages:conversations:"]);
}

export function getMessagePinStatus() {
  return callDb<MessagePinStatus>("getMessagePinStatus");
}

export async function enrollMessagePin(payload: {
  pin: string;
  publicKey: string;
  backup: MessagePinBackup;
  serverShare: string;
}) {
  const result = await callDb<MessagePinStatus>("enrollMessagePin", payload);
  invalidateCurrentUserCaches(["users:", "read:getUser:"]);
  return result;
}

export function unlockMessagePin(pin: string) {
  return callDb<MessagePinUnlockResult>("unlockMessagePin", { pin });
}

export async function markConversationRead(conversationId: string, userId: string, messageIds?: string[]) {
  if (messageIds === undefined) {
    await callDb("markConversationRead", { conversationId, userId });
  } else {
    if (!messageIds.length) return;
    for (let i = 0; i < messageIds.length; i += MESSAGE_RECEIPT_BATCH_SIZE) {
      await callDb("markConversationRead", {
        conversationId, userId, messageIds: messageIds.slice(i, i + MESSAGE_RECEIPT_BATCH_SIZE),
      });
    }
  }
  invalidateCurrentUserCaches([`messages:list:${conversationId}`, `messages:conversations:${userId}`]);
}

export async function getOrCreateConversation(
  userId: string,
  userName: string,
  userPhoto: string,
  otherId: string,
  otherName: string,
  otherPhoto: string
): Promise<string> {
  const result = await callDb<{ conversationId: string }>("getOrCreateConversation", {
    userId,
    userName,
    userPhoto,
    otherId,
    otherName,
    otherPhoto,
  });
  invalidateCurrentUserCaches([`messages:conversations:${userId}`]);
  return result.conversationId;
}

export async function getConversation(conversationId: string): Promise<{
  id: string;
  participants: string[];
  participantNames: Record<string, string>;
  participantPhotos: Record<string, string>;
} | null> {
  const result = await callDbReadCached<{
    conversation: {
      id: string;
      participants: string[];
      participantNames: Record<string, string>;
      participantPhotos: Record<string, string>;
    } | null;
  }>("getConversation", { conversationId });
  return result.conversation;
}

// ─── CALLS (WEBRTC SIGNALING) ───────────────────────────

export async function createCallOffer(input: {
  conversationId: string;
  callerId: string;
  calleeId: string;
  type: "audio" | "video";
  offer: RTCSessionDescriptionInit;
}): Promise<string> {
  const result = await callDb<{ callId: string }>("createCallOffer", {
    input: input as unknown as Record<string, unknown>,
  });
  return result.callId;
}

export async function answerCall(callId: string, answer: RTCSessionDescriptionInit) {
  await callDb<{ ok: true }>("answerCall", {
    callId,
    answer: answer as unknown as Record<string, unknown>,
  });
}

export async function endCall(callId: string, endedBy: string, status: "ended" | "declined" = "ended") {
  await callDb<{ ok: true }>("endCall", {
    callId,
    endedBy,
    status,
  });
}

export function subscribeCall(callId: string, callback: (call: CallSession | null) => void): Unsubscribe {
  return createPollingSubscription({
    strategy: "poll",
    intervalMs: POLL_CALL_MS,
    cacheKey: `calls:get:${callId}`,
    loader: async () => {
      const result = await callDb<{ call: Record<string, unknown> | null }>("getCall", { callId });
      return result.call ? mapCall(result.call) : null;
    },
    onData: callback,
  });
}

export function subscribeIncomingCalls(
  userId: string,
  callback: (calls: CallSession[]) => void,
  options: { intervalMs?: number } = {}
): Unsubscribe {
  const intervalMs = options.intervalMs ?? POLL_INCOMING_CALL_IDLE_MS;
  return createPollingSubscription({
    strategy: "poll",
    intervalMs,
    cacheKey: `calls:incoming:${userId}`,
    loader: async () => {
      const result = await callDb<{ calls: Record<string, unknown>[] }>("listIncomingCalls", { userId });
      return result.calls.map(mapCall);
    },
    onData: callback,
  });
}

export async function addCallCandidate(
  callId: string,
  role: "caller" | "callee",
  candidate: RTCIceCandidateInit
) {
  const parsed = parseCallRef(callId);
  if (parsed.mode === "conversation") {
    return;
  }

  await callDb<{ ok: true }>("addCallCandidate", {
    callId,
    role,
    candidate: candidate as Record<string, unknown>,
  });
}

export function subscribeCallCandidates(
  callId: string,
  role: "caller" | "callee",
  callback: (candidate: RTCIceCandidateInit) => void
): Unsubscribe {
  const parsed = parseCallRef(callId);
  if (parsed.mode === "conversation") {
    return () => {};
  }

  const seen = new Set<string>();

  return createPollingSubscription({
    strategy: "poll",
    intervalMs: POLL_CALL_MS,
    cacheKey: `calls:candidates:${callId}:${role}`,
    loader: () =>
      callDb<{ candidates: Array<{ id: string; candidate: RTCIceCandidateInit }> }>(
        "listCallCandidates",
        { callId, role }
      ),
    onData: (result) => {
      for (const row of result.candidates) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        callback(row.candidate);
      }
    },
  });
}

// ─── NOTIFICATIONS ───────────────────────────────────────

export function subscribeNotifications(
  userId: string,
  callback: (notifs: Notification[]) => void,
  options: { intervalMs?: number } = {}
): Unsubscribe {
  const intervalMs = options.intervalMs ?? POLL_BADGE_MS;
  return createPollingSubscription({
    strategy: "poll",
    intervalMs,
    cacheKey: `notifications:list:${userId}`,
    loader: async () => {
      const result = await callDb<{ notifications: Record<string, unknown>[] }>("listNotifications", {
        userId,
      });
      return result.notifications.map(mapNotification);
    },
    onData: callback,
  });
}

export async function markNotificationRead(notifId: string) {
  await callDb<{ ok: true }>("markNotificationRead", { notifId });
  invalidateCurrentUserCaches(["notifications:list:"]);
}

export async function markAllNotificationsRead(userId: string) {
  await callDb<{ updated: number }>("markAllNotificationsRead", { userId });
  invalidateCurrentUserCaches([`notifications:list:${userId}`]);
}

export async function createNotification(notif: {
  userId: string;
  type: Notification["type"];
  actorName: string;
  actorPhoto: string;
  actorId: string;
  message: string;
  targetUrl: string;
}) {
  await callDb<{ id: string | null }>("createNotification", { notif: notif as Record<string, unknown> });
  invalidateCurrentUserCaches(["notifications:list:"]);
}

// ─── BOOKMARKS ──────────────────────────────────────────

export async function toggleBookmark(
  userId: string,
  postId: string
): Promise<boolean> {
  const result = await callDb<{ bookmarked: boolean }>("toggleBookmark", {
    userId,
    postId,
  });
  invalidateCurrentUserCaches([`bookmarks:list:${userId}`, "read:checkBookmarked:"]);
  return result.bookmarked;
}

export async function checkBookmarked(
  userId: string,
  postId: string
): Promise<boolean> {
  const result = await callDbReadCached<{ bookmarked: boolean }>("checkBookmarked", {
    userId,
    postId,
  });
  return result.bookmarked;
}

export function subscribeBookmarks(
  userId: string,
  callback: (postIds: string[]) => void
): Unsubscribe {
  return createPollingSubscription({
    intervalMs: POLL_DEFAULT_MS,
    cacheKey: `bookmarks:list:${userId}`,
    loader: () => callDb<{ postIds: string[] }>("listBookmarks", { userId }),
    onData: (result) => callback(result.postIds),
  });
}

// ─── LIKED POSTS (for profile "Liked" tab) ──────────────

export async function getUserLikedPostIds(
  userId: string
): Promise<string[]> {
  const result = await callDbReadCached<{ postIds: string[] }>("getUserLikedPostIds", { userId });
  return result.postIds;
}

// ─── SPOTS ───────────────────────────────────────────────

function mapSpot(value: Record<string, unknown>): Spot {
  const coords =
    value.coordinates && typeof value.coordinates === "object"
      ? {
          lat:
            typeof (value.coordinates as { lat?: unknown }).lat === "number"
              ? Number((value.coordinates as { lat: number }).lat)
              : 0,
          lng:
            typeof (value.coordinates as { lng?: unknown }).lng === "number"
              ? Number((value.coordinates as { lng: number }).lng)
              : 0,
        }
      : { lat: 0, lng: 0 };

  const images = Array.isArray(value.images)
    ? (value.images as unknown[]).filter((item): item is string => typeof item === "string")
    : typeof value.image === "string" && value.image
    ? [value.image]
    : [];

  return {
    id: String(value.id || ""),
    spotterId: String(value.spotterId || ""),
    spotterName: String(value.spotterName || "User"),
    spotterPhoto: String(value.spotterPhoto || ""),
    images,
    make: String(value.make || ""),
    model: String(value.model || ""),
    year: typeof value.year === "number" ? value.year : undefined,
    color: typeof value.color === "string" ? value.color : undefined,
    notes: typeof value.notes === "string" ? value.notes : undefined,
    confidence: typeof value.confidence === "number" ? value.confidence : undefined,
    locationLabel: typeof value.locationLabel === "string" ? value.locationLabel : undefined,
    coordinates: coords,
    createdAt: toDate(value.createdAt),
  };
}

const SPOT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function subscribeSpots(
  callback: (spots: Spot[]) => void,
  options: { sinceMs?: number; limitCount?: number } = {}
): Unsubscribe {
  const sinceMs = options.sinceMs ?? SPOT_WINDOW_MS;
  const limitCount = options.limitCount ?? 100;
  return createPollingSubscription({
    intervalMs: POLL_DEFAULT_MS,
    cacheKey: `spots:list:${sinceMs}:${limitCount}`,
    loader: async () => {
      const result = await callDb<{ spots: Record<string, unknown>[] }>("listSpots", {
        sinceMs,
        limitCount,
      });
      return result.spots.map(mapSpot);
    },
    onData: callback,
  });
}

export async function getSpot(spotId: string): Promise<Spot | null> {
  const result = await callDbReadCached<{ spot: Record<string, unknown> | null }>("getSpot", {
    spotId,
  });
  return result.spot ? mapSpot(result.spot) : null;
}

export async function createSpot(spot: {
  spotterId: string;
  spotterName: string;
  spotterPhoto: string;
  images: string[];
  make: string;
  model: string;
  year?: number;
  color?: string;
  notes?: string;
  confidence?: number;
  locationLabel?: string;
  coordinates: { lat: number; lng: number };
}): Promise<{ id: string }> {
  const result = await callDb<{ id: string }>("createSpot", spot as Record<string, unknown>);
  invalidateCurrentUserCaches(["spots:list:"]);
  return { id: result.id };
}

export async function deletePost(postId: string): Promise<void> {
  await callDb<{ ok: true }>("deletePost", { postId });
  invalidateCurrentUserCaches([
    "posts:list:",
    "read:getPost:",
    "read:getUserLikedPostIds:",
    "bookmarks:list:",
  ]);
}

export async function shareEventTip(url: string, notes: string, flyer?: string) {
  return callDb<{ received: boolean; needsFlyer: boolean }>("submitEventTip", { url, notes, ...(flyer ? { flyer } : {}) });
}

export function listEventTips(waiting: boolean, after?: string) {
  return callDb<{ tips: import("./event-directory").ReviewItem[]; next: string | null }>("listEventTips", { waiting, after });
}

export function getEventFlyers(id: string) {
  return callDb<{ images: string[] }>("getEventFlyers", { id });
}

export async function reviewEventTip(id: string, revision: string, action: "publish" | "dismiss", related: { id: string; revision: string }[] = []) {
  const result = await callDb<{ eventId: string | null }>("reviewEventTip", { id, revision, action, related });
  invalidateCurrentUserCaches(["events:list", "events:detail:"]);
  return result;
}
