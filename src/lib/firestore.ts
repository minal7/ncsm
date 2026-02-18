import {
  db,
  isConfigured,
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
} from "./firebase";
import {
  onSnapshot,
  setDoc,
  increment,
  arrayUnion,
  arrayRemove,
  Timestamp,
  deleteField,
  type Unsubscribe,
} from "firebase/firestore";
import type {
  Post,
  Car,
  CarEvent,
  Comment,
  Conversation,
  DirectMessage,
  Notification,
  User,
} from "@/types";

function ensureDb() {
  if (!db) throw new Error("Firestore is not configured");
  return db;
}

function tsToDate(ts: unknown): Date {
  if (ts instanceof Timestamp) return ts.toDate();
  if (ts instanceof Date) return ts;
  if (typeof ts === "string" || typeof ts === "number") return new Date(ts);
  // Firestore Timestamp serialized as plain object (e.g. after hydration or cross-boundary)
  if (ts && typeof ts === "object" && "seconds" in ts && typeof (ts as { seconds: number }).seconds === "number") {
    return new Date((ts as { seconds: number }).seconds * 1000);
  }
  return new Date();
}

// ─── POSTS ───────────────────────────────────────────────

export function subscribePosts(
  callback: (posts: Post[]) => void,
  limitCount = 50
): Unsubscribe {
  const firestore = ensureDb();
  const q = query(
    collection(firestore, "posts"),
    orderBy("createdAt", "desc"),
    limit(limitCount)
  );
  return onSnapshot(q, (snap) => {
    const posts = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        authorId: data.authorId,
        authorName: data.authorName,
        authorPhoto: data.authorPhoto,
        content: data.content,
        images: data.images || [],
        carTag: data.carTag || undefined,
        likes: data.likesCount || 0,
        comments: data.commentsCount || 0,
        createdAt: tsToDate(data.createdAt),
      } as Post;
    });
    callback(posts);
  });
}

export async function createPost(post: {
  authorId: string;
  authorName: string;
  authorPhoto: string;
  content: string;
  images: string[];
  carTag?: { make: string; model: string; year: number; carId?: string };
}) {
  const firestore = ensureDb();
  const { carTag, ...rest } = post;
  return addDoc(collection(firestore, "posts"), {
    ...rest,
    ...(carTag != null && { carTag }),
    likesCount: 0,
    commentsCount: 0,
    createdAt: serverTimestamp(),
  });
}

export async function toggleLike(
  collectionName: string,
  docId: string,
  userId: string
): Promise<boolean> {
  const firestore = ensureDb();
  const likeRef = doc(firestore, collectionName, docId, "likes", userId);
  const likeSnap = await getDoc(likeRef);

  if (likeSnap.exists()) {
    await deleteDoc(likeRef);
    await updateDoc(doc(firestore, collectionName, docId), {
      likesCount: increment(-1),
    });
    return false;
  } else {
    await setDoc(likeRef, { createdAt: serverTimestamp() });
    await updateDoc(doc(firestore, collectionName, docId), {
      likesCount: increment(1),
    });
    return true;
  }
}

export async function checkLiked(
  collectionName: string,
  docId: string,
  userId: string
): Promise<boolean> {
  const firestore = ensureDb();
  const likeRef = doc(firestore, collectionName, docId, "likes", userId);
  const snap = await getDoc(likeRef);
  return snap.exists();
}

// ─── COMMENTS ────────────────────────────────────────────

export function subscribeComments(
  postId: string,
  callback: (comments: Comment[]) => void
): Unsubscribe {
  const firestore = ensureDb();
  const q = query(
    collection(firestore, "posts", postId, "comments"),
    orderBy("createdAt", "asc")
  );
  return onSnapshot(q, (snap) => {
    const comments = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        postId,
        authorId: data.authorId,
        authorName: data.authorName,
        authorPhoto: data.authorPhoto,
        content: data.content,
        likes: data.likesCount || 0,
        replyTo: data.replyTo || undefined,
        replyToName: data.replyToName || undefined,
        createdAt: tsToDate(data.createdAt),
        authorCarTag: data.authorCarTag || undefined,
      } as Comment;
    });
    callback(comments);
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
  const firestore = ensureDb();
  const { replyTo, replyToName, authorCarTag, ...rest } = comment;
  await addDoc(collection(firestore, "posts", postId, "comments"), {
    ...rest,
    ...(replyTo && { replyTo, replyToName: replyToName || "" }),
    ...(authorCarTag && { authorCarTag }),
    likesCount: 0,
    createdAt: serverTimestamp(),
  });
  await updateDoc(doc(firestore, "posts", postId), {
    commentsCount: increment(1),
  });
}

// ─── CAR COMMENTS ───────────────────────────────────────

export function subscribeCarComments(
  carId: string,
  callback: (comments: Comment[]) => void
): Unsubscribe {
  const firestore = ensureDb();
  const q = query(
    collection(firestore, "cars", carId, "comments"),
    orderBy("createdAt", "asc")
  );
  return onSnapshot(q, (snap) => {
    const comments = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        postId: carId,
        authorId: data.authorId,
        authorName: data.authorName,
        authorPhoto: data.authorPhoto,
        content: data.content,
        likes: data.likesCount || 0,
        replyTo: data.replyTo || undefined,
        replyToName: data.replyToName || undefined,
        createdAt: tsToDate(data.createdAt),
        authorCarTag: data.authorCarTag || undefined,
      } as Comment;
    });
    callback(comments);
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
  const firestore = ensureDb();
  const { replyTo, replyToName, authorCarTag, ...rest } = comment;
  await addDoc(collection(firestore, "cars", carId, "comments"), {
    ...rest,
    ...(replyTo && { replyTo, replyToName: replyToName || "" }),
    ...(authorCarTag && { authorCarTag }),
    likesCount: 0,
    createdAt: serverTimestamp(),
  });
}

// ─── CARS ────────────────────────────────────────────────

export function subscribeCars(
  callback: (cars: Car[]) => void
): Unsubscribe {
  const firestore = ensureDb();
  const q = query(
    collection(firestore, "cars"),
    orderBy("createdAt", "desc")
  );
  return onSnapshot(q, (snap) => {
    const cars = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId,
        ownerName: data.ownerName,
        ownerPhoto: data.ownerPhoto,
        make: data.make,
        model: data.model,
        year: data.year,
        color: data.color,
        description: data.description,
        images: data.images || [],
        specs: data.specs || undefined,
        mods: data.mods || [],
        likes: data.likesCount || 0,
        createdAt: tsToDate(data.createdAt),
      } as Car;
    });
    callback(cars);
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
  const firestore = ensureDb();
  const { specs, mods, ...rest } = car;
  return addDoc(collection(firestore, "cars"), {
    ...rest,
    ...(specs != null && { specs }),
    ...(mods != null && { mods }),
    likesCount: 0,
    createdAt: serverTimestamp(),
  });
}

export async function getCar(carId: string): Promise<Car | null> {
  const firestore = ensureDb();
  const snap = await getDoc(doc(firestore, "cars", carId));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    id: snap.id,
    ownerId: data.ownerId,
    ownerName: data.ownerName,
    ownerPhoto: data.ownerPhoto,
    make: data.make,
    model: data.model,
    year: data.year,
    color: data.color,
    description: data.description,
    images: data.images || [],
    specs: data.specs || undefined,
    mods: data.mods || [],
    likes: data.likesCount || 0,
    createdAt: tsToDate(data.createdAt),
  } as Car;
}

// ─── EVENTS ──────────────────────────────────────────────

export function subscribeEvents(
  callback: (events: CarEvent[]) => void
): Unsubscribe {
  const firestore = ensureDb();
  const q = query(
    collection(firestore, "events"),
    orderBy("date", "asc")
  );
  return onSnapshot(q, (snap) => {
    const events = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: data.title,
        description: data.description,
        image: data.image,
        date: tsToDate(data.date),
        endDate: data.endDate ? tsToDate(data.endDate) : undefined,
        location: data.location,
        address: data.address,
        coordinates: data.coordinates || undefined,
        organizer: data.organizer,
        attendees: data.attendeesCount || 0,
        maxAttendees: data.maxAttendees || undefined,
        category: data.category,
        tags: data.tags || [],
      } as CarEvent;
    });
    callback(events);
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
  }
) {
  const firestore = ensureDb();
  const rsvpRef = doc(firestore, "events", eventId, "rsvps", userId);
  const existing = await getDoc(rsvpRef);

  if (data.status === "not-going") {
    if (existing.exists()) {
      await deleteDoc(rsvpRef);
      await updateDoc(doc(firestore, "events", eventId), {
        attendeesCount: increment(-1),
      });
    }
    return;
  }

  if (!existing.exists()) {
    await updateDoc(doc(firestore, "events", eventId), {
      attendeesCount: increment(1),
    });
  }

  const { note, ...rsvpRest } = data;
  await setDoc(rsvpRef, {
    ...rsvpRest,
    ...(note != null && { note }),
    rsvpDate: serverTimestamp(),
  });
}

export async function checkRsvp(
  eventId: string,
  userId: string
): Promise<{ attending: boolean; data?: Record<string, unknown> }> {
  const firestore = ensureDb();
  const rsvpRef = doc(firestore, "events", eventId, "rsvps", userId);
  const snap = await getDoc(rsvpRef);
  if (snap.exists()) {
    return { attending: true, data: snap.data() as Record<string, unknown> };
  }
  return { attending: false };
}

// ─── USERS ───────────────────────────────────────────────

export async function getUser(uid: string): Promise<User | null> {
  const firestore = ensureDb();
  const snap = await getDoc(doc(firestore, "users", uid));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    uid: snap.id,
    displayName: data.displayName,
    email: data.email,
    photoURL: data.photoURL,
    bio: data.bio || "",
    location: data.location || "",
    joinedAt: tsToDate(data.joinedAt),
    carsCount: data.carsCount || 0,
    followersCount: data.followersCount || 0,
    followingCount: data.followingCount || 0,
    displayCar: data.displayCar || undefined,
  } as User;
}

export async function getAllUsers(): Promise<User[]> {
  const firestore = ensureDb();
  const snap = await getDocs(collection(firestore, "users"));
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      uid: d.id,
      displayName: data.displayName || "",
      email: data.email || "",
      photoURL: data.photoURL || "",
      bio: data.bio || "",
      location: data.location || "",
      joinedAt: tsToDate(data.joinedAt),
      carsCount: data.carsCount || 0,
      followersCount: data.followersCount || 0,
      followingCount: data.followingCount || 0,
    } as User;
  });
}

export async function createOrUpdateUser(uid: string, data: Partial<User>) {
  const firestore = ensureDb();
  await setDoc(
    doc(firestore, "users", uid),
    { ...data, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

export async function clearUserDisplayCar(uid: string) {
  const firestore = ensureDb();
  await updateDoc(doc(firestore, "users", uid), {
    displayCar: deleteField(),
  } as Record<string, unknown>);
}

export async function toggleFollow(
  currentUserId: string,
  targetUserId: string
): Promise<boolean> {
  const firestore = ensureDb();
  const followRef = doc(
    firestore,
    "follows",
    `${currentUserId}_${targetUserId}`
  );
  const snap = await getDoc(followRef);

  if (snap.exists()) {
    await deleteDoc(followRef);
    await updateDoc(doc(firestore, "users", targetUserId), {
      followersCount: increment(-1),
    });
    await updateDoc(doc(firestore, "users", currentUserId), {
      followingCount: increment(-1),
    });
    return false;
  } else {
    await setDoc(followRef, {
      followerId: currentUserId,
      followedId: targetUserId,
      createdAt: serverTimestamp(),
    });
    await updateDoc(doc(firestore, "users", targetUserId), {
      followersCount: increment(1),
    });
    await updateDoc(doc(firestore, "users", currentUserId), {
      followingCount: increment(1),
    });
    return true;
  }
}

export async function checkFollowing(
  currentUserId: string,
  targetUserId: string
): Promise<boolean> {
  const firestore = ensureDb();
  const followRef = doc(
    firestore,
    "follows",
    `${currentUserId}_${targetUserId}`
  );
  const snap = await getDoc(followRef);
  return snap.exists();
}

// ─── MESSAGES ────────────────────────────────────────────

export function subscribeConversations(
  userId: string,
  callback: (convos: Conversation[]) => void
): Unsubscribe {
  const firestore = ensureDb();
  const q = query(
    collection(firestore, "conversations"),
    where("participants", "array-contains", userId),
    orderBy("lastMessageTime", "desc")
  );
  return onSnapshot(q, (snap) => {
    const convos = snap.docs.map((d) => {
      const data = d.data();
      const otherId = (data.participants as string[]).find(
        (id: string) => id !== userId
      );
      return {
        id: d.id,
        participantId: otherId || "",
        participantName: data.participantNames?.[otherId || ""] || "Unknown",
        participantPhoto:
          data.participantPhotos?.[otherId || ""] || "",
        lastMessage: data.lastMessage || "",
        lastMessageTime: tsToDate(data.lastMessageTime),
        unread: data.unreadCounts?.[userId] || 0,
      } as Conversation;
    });
    callback(convos);
  });
}

export function subscribeMessages(
  conversationId: string,
  callback: (messages: DirectMessage[]) => void
): Unsubscribe {
  const firestore = ensureDb();
  const q = query(
    collection(firestore, "conversations", conversationId, "messages"),
    orderBy("timestamp", "asc")
  );
  return onSnapshot(q, (snap) => {
    const messages = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        conversationId,
        senderId: data.senderId,
        content: data.content,
        timestamp: tsToDate(data.timestamp),
      } as DirectMessage;
    });
    callback(messages);
  });
}

export async function sendMessage(
  conversationId: string,
  senderId: string,
  content: string
) {
  const firestore = ensureDb();
  await addDoc(
    collection(firestore, "conversations", conversationId, "messages"),
    {
      senderId,
      content,
      timestamp: serverTimestamp(),
    }
  );
  await updateDoc(doc(firestore, "conversations", conversationId), {
    lastMessage: content,
    lastMessageTime: serverTimestamp(),
  });
}

export async function getOrCreateConversation(
  userId: string,
  userName: string,
  userPhoto: string,
  otherId: string,
  otherName: string,
  otherPhoto: string
): Promise<string> {
  const firestore = ensureDb();
  const q = query(
    collection(firestore, "conversations"),
    where("participants", "array-contains", userId)
  );
  const snap = await getDocs(q);
  const existing = snap.docs.find((d) => {
    const data = d.data();
    return (data.participants as string[]).includes(otherId);
  });

  if (existing) return existing.id;

  const newConvo = await addDoc(collection(firestore, "conversations"), {
    participants: [userId, otherId],
    participantNames: { [userId]: userName, [otherId]: otherName },
    participantPhotos: { [userId]: userPhoto, [otherId]: otherPhoto },
    lastMessage: "",
    lastMessageTime: serverTimestamp(),
    unreadCounts: { [userId]: 0, [otherId]: 0 },
  });
  return newConvo.id;
}

// ─── NOTIFICATIONS ───────────────────────────────────────

export function subscribeNotifications(
  userId: string,
  callback: (notifs: Notification[]) => void
): Unsubscribe {
  const firestore = ensureDb();
  const q = query(
    collection(firestore, "notifications"),
    where("userId", "==", userId),
    orderBy("createdAt", "desc"),
    limit(30)
  );
  return onSnapshot(q, (snap) => {
    const notifs = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        type: data.type,
        actorName: data.actorName,
        actorPhoto: data.actorPhoto,
        actorId: data.actorId,
        message: data.message,
        targetUrl: data.targetUrl,
        read: data.read || false,
        createdAt: tsToDate(data.createdAt),
      } as Notification;
    });
    callback(notifs);
  });
}

export async function markNotificationRead(notifId: string) {
  const firestore = ensureDb();
  await updateDoc(doc(firestore, "notifications", notifId), { read: true });
}

export async function markAllNotificationsRead(userId: string) {
  const firestore = ensureDb();
  const q = query(
    collection(firestore, "notifications"),
    where("userId", "==", userId),
    where("read", "==", false)
  );
  const snap = await getDocs(q);
  const batch = snap.docs.map((d) =>
    updateDoc(doc(firestore, "notifications", d.id), { read: true })
  );
  await Promise.all(batch);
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
  const firestore = ensureDb();
  await addDoc(collection(firestore, "notifications"), {
    ...notif,
    read: false,
    createdAt: serverTimestamp(),
  });
}

// ─── BOOKMARKS ──────────────────────────────────────────

export async function toggleBookmark(
  userId: string,
  postId: string
): Promise<boolean> {
  const firestore = ensureDb();
  const bookmarkRef = doc(firestore, "users", userId, "bookmarks", postId);
  const snap = await getDoc(bookmarkRef);

  if (snap.exists()) {
    await deleteDoc(bookmarkRef);
    return false;
  } else {
    await setDoc(bookmarkRef, {
      postId,
      createdAt: serverTimestamp(),
    });
    return true;
  }
}

export async function checkBookmarked(
  userId: string,
  postId: string
): Promise<boolean> {
  const firestore = ensureDb();
  const bookmarkRef = doc(firestore, "users", userId, "bookmarks", postId);
  const snap = await getDoc(bookmarkRef);
  return snap.exists();
}

export function subscribeBookmarks(
  userId: string,
  callback: (postIds: string[]) => void
): Unsubscribe {
  const firestore = ensureDb();
  const q = query(
    collection(firestore, "users", userId, "bookmarks"),
    orderBy("createdAt", "desc")
  );
  return onSnapshot(q, (snap) => {
    const ids = snap.docs.map((d) => d.id);
    callback(ids);
  });
}

// ─── LIKED POSTS (for profile "Liked" tab) ──────────────

export async function getUserLikedPostIds(
  userId: string
): Promise<string[]> {
  const firestore = ensureDb();
  const q = query(collection(firestore, "posts"));
  const postsSnap = await getDocs(q);
  const likedIds: string[] = [];

  await Promise.all(
    postsSnap.docs.map(async (postDoc) => {
      const likeRef = doc(firestore, "posts", postDoc.id, "likes", userId);
      const likeSnap = await getDoc(likeRef);
      if (likeSnap.exists()) {
        likedIds.push(postDoc.id);
      }
    })
  );

  return likedIds;
}
