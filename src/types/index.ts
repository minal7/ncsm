export interface E2EEPrivateKeyBackup {
  /** Payload schema version for backward-compatible migrations. */
  version: number;
  /** Symmetric backup algorithm used to encrypt the private key blob. */
  algorithm: "PBKDF2-AES-GCM";
  /** PBKDF2 iteration count used for key derivation from passphrase. */
  iterations: number;
  /** Base64 salt for PBKDF2 derivation. */
  salt: string;
  /** Base64 IV for AES-GCM encryption. */
  iv: string;
  /** Base64 encrypted payload that contains { privateJwk, publicKey }. */
  ciphertext: string;
  /** When this backup was first created. */
  createdAt?: Date;
  /** Last time this backup blob was updated. */
  updatedAt?: Date;
}

/**
 * Private key wrapped with a high-entropy secret derived from a WebAuthn
 * passkey (PRF extension). The secret is produced by the device authenticator
 * and never stored server-side; only this ciphertext + the passkey reference
 * live in the backend.
 */
export interface E2EEPasskeyBackup {
  version: number;
  algorithm: "AES-GCM";
  /** Base64url credential id of the passkey that unlocks this backup. */
  credentialId: string;
  /** Base64 PRF salt used to derive the wrapping secret from the passkey. */
  prfSalt: string;
  /** Base64 IV for AES-GCM. */
  iv: string;
  /** Base64 encrypted { privateJwk, publicKey } payload. */
  ciphertext: string;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * Passkey-wrapped message key material released by the server's PIN escrow
 * after the account owner has authenticated the PIN. The server-share itself
 * is deliberately not part of this persisted blob.
 */
export interface MessagePinBackup {
  version: number;
  credentialId: string;
  prfSalt: string;
  iv: string;
  ciphertext: string;
}

export type MessagePinStatus =
  | { status: "none"; attemptsRemaining?: number }
  | { status: "active"; attemptsRemaining: number }
  | { status: "locked"; attemptsRemaining: 0 };

export type MessagePinUnlockResult =
  | {
      status: "unlocked";
      publicKey: string;
      backup: MessagePinBackup;
      /** URL-safe base64 encoded, 32-byte escrow share. */
      serverShare: string;
      attemptsRemaining: number;
    }
  | { status: "invalid"; attemptsRemaining: number }
  | { status: "locked"; attemptsRemaining: 0 }
  | { status: "none" };

export interface User {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  bannerURL?: string;
  bio?: string;
  location?: string;
  joinedAt: Date;
  carsCount: number;
  followersCount: number;
  followingCount: number;
  /** Flair shown next to name in comments; must be one of the user's garage cars (set in settings). */
  displayCar?: { make: string; model: string; year: number; carId?: string };
  /** Public key used for end-to-end encrypted direct messages. */
  e2eePublicKey?: string;
  /** Recovery-code-encrypted private key backup (PBKDF2). Returned to the owner only. */
  e2eePrivateKeyBackup?: E2EEPrivateKeyBackup;
  /** Passkey-wrapped private key backup (WebAuthn PRF). Returned to the owner only. */
  e2eePasskeyBackup?: E2EEPasskeyBackup;
  /**
   * @deprecated Insecure: stored the backup decryption secret next to the
   * ciphertext. Never written anymore; purged from existing docs. Kept only so
   * legacy reads can detect and ignore it.
   */
  e2eeKeySecret?: string;
  /** Notification preferences persisted to backend. */
  notificationSettings?: {
    likes: boolean;
    comments: boolean;
    follows: boolean;
    events: boolean;
    messages: boolean;
    email: boolean;
  };
  /** Privacy preferences persisted to backend. */
  privacySettings?: {
    profilePublic: boolean;
    showLocation: boolean;
    showEmail: boolean;
    allowDMs: boolean;
    sendReadReceipts?: boolean;
  };
}

export interface Car {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerPhoto: string;
  make: string;
  model: string;
  year: number;
  color: string;
  description: string;
  images: string[];
  specs?: {
    engine?: string;
    horsepower?: number;
    transmission?: string;
    drivetrain?: string;
    mileage?: number;
  };
  mods?: string[];
  likes: number;
  createdAt: Date;
}

export interface Post {
  id: string;
  authorId: string;
  authorName: string;
  authorPhoto: string;
  content: string;
  images: string[];
  carTag?: {
    make: string;
    model: string;
    year: number;
    carId?: string;
  };
  likes: number;
  comments: number;
  isLiked?: boolean;
  createdAt: Date;
}

export interface Comment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorPhoto: string;
  content: string;
  likes: number;
  replyTo?: string;
  replyToName?: string;
  createdAt: Date;
  /** Commenter's flair (their display car from garage). */
  authorCarTag?: { make: string; model: string; year: number; carId?: string };
}

export interface CarEvent {
  id: string;
  redirectedFrom?: string;
  title: string;
  description: string;
  image: string;
  date: Date;
  endDate?: Date;
  location: string;
  address: string;
  coordinates?: {
    lat: number;
    lng: number;
  };
  organizer: string;
  attendees: number;
  maxAttendees?: number;
  category: EventCategory;
  tags: string[];
  isAttending?: boolean;
  state?: string;
  timeZone?: string;
  timePrecision?: "time" | "day" | "all-day";
  listingStatus?: "scheduled" | "cancelled" | "withdrawn";
  sources?: import("@/lib/event-directory").EventSourceLink[];
}

export type EventCategory =
  | "car-show"
  | "cars-and-coffee"
  | "track-day"
  | "cruise"
  | "auction"
  | "swap-meet"
  | "drift"
  | "drag-race"
  | "rally"
  | "meetup";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}

export interface Conversation {
  id: string;
  participantId: string;
  participantName: string;
  participantPhoto: string;
  lastMessage: string;
  lastMessageTime: Date;
  unread: number;
  /** Present while this inbox snapshot awaits delivery acknowledgment. */
  deliveryToken?: string;
}

export const MESSAGE_RECEIPT_BATCH_SIZE = 100;

export interface DirectMessage {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  encrypted?: boolean;
  ciphertext?: string;
  iv?: string;
  senderPublicKey?: string;
  recipientPublicKey?: string;
  attachmentUrl?: string;
  attachmentType?: "image";
  decryptError?: boolean;
  /** Visible to the sender. */
  receipt?: "sent" | "delivered" | "read";
  /** Returned only to the recipient, including when read sharing is off. */
  viewed?: boolean;
  timestamp: Date;
}

export interface FollowRelation {
  id: string;
  followerId: string;
  followerName: string;
  followerPhoto: string;
  followedId: string;
  followedName: string;
  followedPhoto: string;
  createdAt: Date;
}

export interface CallSession {
  id: string;
  conversationId: string;
  callerId: string;
  calleeId: string;
  type: "audio" | "video";
  status: "ringing" | "active" | "ended" | "declined";
  offer?: RTCSessionDescriptionInit;
  answer?: RTCSessionDescriptionInit;
  createdAt: Date;
  answeredAt?: Date;
  endedAt?: Date;
  endedBy?: string;
}

export interface Notification {
  id: string;
  type: "like" | "comment" | "follow" | "event" | "mention";
  actorName: string;
  actorPhoto: string;
  actorId: string;
  message: string;
  targetUrl: string;
  read: boolean;
  createdAt: Date;
}

export interface RSVPData {
  eventId: string;
  userId: string;
  status: "going" | "interested" | "not-going";
  carsToDisplay: string[];
  guestCount: number;
  note?: string;
  rsvpDate: Date;
}

export interface InteractionUser {
  userId: string;
  userName: string;
  userPhoto: string;
  createdAt: Date;
}

export interface EventAttendee extends InteractionUser {
  status: "going" | "interested";
  guestCount: number;
  carsToDisplay: string[];
  note?: string;
}

export interface Spot {
  id: string;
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
  createdAt: Date;
}
