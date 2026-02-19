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
}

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
