export interface User {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  bio?: string;
  location?: string;
  joinedAt: Date;
  carsCount: number;
  followersCount: number;
  followingCount: number;
  /** Flair shown next to name in comments; must be one of the user's garage cars (set in settings). */
  displayCar?: { make: string; model: string; year: number; carId?: string };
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
  timestamp: Date;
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
