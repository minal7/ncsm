import {
  db,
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
  runTransaction,
  Timestamp,
  deleteField,
  collectionGroup,
  writeBatch,
  type DocumentReference,
  type DocumentData,
  type QuerySnapshot,
  type Unsubscribe,
} from "firebase/firestore";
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
  User,
  InteractionUser,
  EventAttendee,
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

function normalizeSessionDescription(
  value: RTCSessionDescriptionInit | RTCSessionDescription
): RTCSessionDescriptionInit {
  const normalized: RTCSessionDescriptionInit = { type: value.type };
  if (typeof value.sdp === "string") {
    normalized.sdp = value.sdp;
  }
  return normalized;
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
  userId: string,
  meta?: { userName?: string; userPhoto?: string }
): Promise<boolean> {
  const firestore = ensureDb();
  const likeRef = doc(firestore, collectionName, docId, "likes", userId);
  const targetRef = doc(firestore, collectionName, docId);

  let userName = (meta?.userName || "").trim();
  let userPhoto = meta?.userPhoto || "";
  if (!userName) {
    try {
      const profile = await getUser(userId);
      if (profile) {
        userName = profile.displayName || userName;
        userPhoto = profile.photoURL || userPhoto;
      }
    } catch {
      // Keep like write resilient even if profile lookup fails.
    }
  }

  return runTransaction(firestore, async (tx) => {
    const [likeSnap, targetSnap] = await Promise.all([
      tx.get(likeRef),
      tx.get(targetRef),
    ]);
    const currentLikesRaw = targetSnap.data()?.likesCount;
    const currentLikes = typeof currentLikesRaw === "number" ? currentLikesRaw : 0;

    if (likeSnap.exists()) {
      tx.delete(likeRef);
      tx.update(targetRef, { likesCount: Math.max(0, currentLikes - 1) });
      return false;
    }

    tx.set(likeRef, {
      userId,
      userName: userName || "User",
      userPhoto,
      createdAt: serverTimestamp(),
    });
    tx.update(targetRef, { likesCount: currentLikes + 1 });
    return true;
  });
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

export function subscribeLikeCount(
  collectionName: string,
  docId: string,
  callback: (count: number) => void
): Unsubscribe {
  const firestore = ensureDb();
  return onSnapshot(collection(firestore, collectionName, docId, "likes"), (snap) => {
    callback(snap.size);
  });
}

function likeDocToUser(id: string, data: Record<string, unknown>): InteractionUser {
  return {
    userId: id,
    userName: String(data.userName || "User"),
    userPhoto: String(data.userPhoto || ""),
    createdAt: tsToDate(data.createdAt),
  };
}

export function subscribeLikes(
  collectionName: string,
  docId: string,
  callback: (users: InteractionUser[]) => void
): Unsubscribe {
  const firestore = ensureDb();
  const q = query(collection(firestore, collectionName, docId, "likes"), orderBy("createdAt", "desc"));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => likeDocToUser(d.id, d.data())));
  });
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

export function subscribeCommentCount(
  postId: string,
  callback: (count: number) => void
): Unsubscribe {
  const firestore = ensureDb();
  return onSnapshot(collection(firestore, "posts", postId, "comments"), (snap) => {
    callback(snap.size);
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
    userName?: string;
    userPhoto?: string;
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

  const { note, userName, userPhoto, ...rsvpRest } = data;
  await setDoc(rsvpRef, {
    ...rsvpRest,
    ...(note != null && { note }),
    ...(userName ? { userName } : {}),
    ...(userPhoto ? { userPhoto } : {}),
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

function rsvpDocToAttendee(id: string, data: Record<string, unknown>): EventAttendee | null {
  const status = data.status as EventAttendee["status"] | undefined;
  if (status !== "going" && status !== "interested") return null;
  return {
    userId: id,
    userName: String(data.userName || "User"),
    userPhoto: String(data.userPhoto || ""),
    createdAt: tsToDate(data.rsvpDate),
    status,
    guestCount: typeof data.guestCount === "number" ? data.guestCount : 0,
    carsToDisplay: Array.isArray(data.carsToDisplay)
      ? (data.carsToDisplay as string[]).filter((v) => typeof v === "string")
      : [],
    note: typeof data.note === "string" ? data.note : undefined,
  };
}

export function subscribeEventAttendees(
  eventId: string,
  callback: (attendees: EventAttendee[]) => void
): Unsubscribe {
  const firestore = ensureDb();
  return onSnapshot(collection(firestore, "events", eventId, "rsvps"), (snap) => {
    const attendees = snap.docs
      .map((d) => rsvpDocToAttendee(d.id, d.data()))
      .filter((row): row is EventAttendee => Boolean(row))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    callback(attendees);
  });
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
    bannerURL: data.bannerURL || "",
    bio: data.bio || "",
    location: data.location || "",
    joinedAt: tsToDate(data.joinedAt),
    carsCount: data.carsCount || 0,
    followersCount: data.followersCount || 0,
    followingCount: data.followingCount || 0,
    displayCar: data.displayCar || undefined,
    e2eePublicKey: data.e2eePublicKey || undefined,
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
      bannerURL: data.bannerURL || "",
      bio: data.bio || "",
      location: data.location || "",
      joinedAt: tsToDate(data.joinedAt),
      carsCount: data.carsCount || 0,
      followersCount: data.followersCount || 0,
      followingCount: data.followingCount || 0,
      e2eePublicKey: data.e2eePublicKey || undefined,
    } as User;
  });
}

export function subscribeUsers(callback: (users: User[]) => void): Unsubscribe {
  const firestore = ensureDb();
  return onSnapshot(collection(firestore, "users"), (snap) => {
    const users = snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: d.id,
        displayName: data.displayName || "",
        email: data.email || "",
        photoURL: data.photoURL || "",
        bannerURL: data.bannerURL || "",
        bio: data.bio || "",
        location: data.location || "",
        joinedAt: tsToDate(data.joinedAt),
        carsCount: data.carsCount || 0,
        followersCount: data.followersCount || 0,
        followingCount: data.followingCount || 0,
        displayCar: data.displayCar || undefined,
        e2eePublicKey: data.e2eePublicKey || undefined,
      } as User;
    });
    callback(users);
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

type ProfileReferencePatch = {
  displayName?: string;
  photoURL?: string;
  displayCar?: User["displayCar"] | null;
};

function hasOwnField<T extends object, K extends PropertyKey>(obj: T, key: K): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

async function runSafeQuery(
  label: string,
  loader: () => Promise<QuerySnapshot<DocumentData>>
): Promise<QuerySnapshot<DocumentData> | null> {
  try {
    return await loader();
  } catch (err) {
    console.warn(`Skipping profile reference sync for ${label}:`, err);
    return null;
  }
}

async function commitUpdatesInChunks(
  firestore: ReturnType<typeof ensureDb>,
  updates: Array<{ ref: DocumentReference<DocumentData>; data: Record<string, unknown> }>
) {
  const CHUNK_SIZE = 400;
  for (let index = 0; index < updates.length; index += CHUNK_SIZE) {
    const batch = writeBatch(firestore);
    const chunk = updates.slice(index, index + CHUNK_SIZE);
    for (const update of chunk) {
      batch.update(update.ref, update.data);
    }
    try {
      await batch.commit();
    } catch (err) {
      // If one document update is blocked by rules, retry each update independently
      // so allowed profile references still get synced.
      console.warn("Batch profile sync chunk failed; retrying individual updates.", err);
      for (const update of chunk) {
        try {
          await updateDoc(update.ref, update.data);
        } catch (singleErr) {
          console.warn("Skipping profile sync update for document:", update.ref.path, singleErr);
        }
      }
    }
  }
}

export async function syncUserProfileReferences(uid: string, patch: ProfileReferencePatch) {
  const firestore = ensureDb();
  const hasDisplayName = typeof patch.displayName === "string";
  const hasPhotoURL = typeof patch.photoURL === "string";
  const hasDisplayCar = hasOwnField(patch, "displayCar");

  if (!hasDisplayName && !hasPhotoURL && !hasDisplayCar) {
    return;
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
    runSafeQuery("posts", () =>
      getDocs(query(collection(firestore, "posts"), where("authorId", "==", uid)))
    ),
    runSafeQuery("cars", () =>
      getDocs(query(collection(firestore, "cars"), where("ownerId", "==", uid)))
    ),
    runSafeQuery("comments", () =>
      getDocs(query(collectionGroup(firestore, "comments"), where("authorId", "==", uid)))
    ),
    runSafeQuery("follows (as follower)", () =>
      getDocs(query(collection(firestore, "follows"), where("followerId", "==", uid)))
    ),
    runSafeQuery("follows (as followed)", () =>
      getDocs(query(collection(firestore, "follows"), where("followedId", "==", uid)))
    ),
    runSafeQuery("likes", () =>
      getDocs(query(collectionGroup(firestore, "likes"), where("userId", "==", uid)))
    ),
    runSafeQuery("notifications", () =>
      getDocs(query(collection(firestore, "notifications"), where("actorId", "==", uid)))
    ),
    runSafeQuery("conversations", () =>
      getDocs(query(collection(firestore, "conversations"), where("participants", "array-contains", uid)))
    ),
    runSafeQuery("event RSVPs", () =>
      getDocs(query(collectionGroup(firestore, "rsvps"), where("userId", "==", uid)))
    ),
  ]);

  if (postsSnap) {
    for (const row of postsSnap.docs) {
      const updateData: Record<string, unknown> = {};
      if (hasDisplayName) updateData.authorName = patch.displayName || "User";
      if (hasPhotoURL) updateData.authorPhoto = patch.photoURL || "";
      if (hasDisplayCar) {
        updateData.carTag = flairValue ? flairValue : deleteField();
      }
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
        updateData.authorCarTag = flairValue ? flairValue : deleteField();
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

  try {
    await commitUpdatesInChunks(firestore, updates);
  } catch (err) {
    console.warn("Profile reference sync partially failed:", err);
  }
}

export async function clearUserDisplayCar(uid: string) {
  const firestore = ensureDb();
  await updateDoc(doc(firestore, "users", uid), {
    displayCar: deleteField(),
  } as Record<string, unknown>);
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
  const firestore = ensureDb();
  const followRef = doc(
    firestore,
    "follows",
    `${currentUserId}_${targetUserId}`
  );
  const snap = await getDoc(followRef);

  if (snap.exists()) {
    await deleteDoc(followRef);
    return false;
  } else {
    await setDoc(followRef, {
      followerId: currentUserId,
      followedId: targetUserId,
      followerName: meta.followerName,
      followerPhoto: meta.followerPhoto,
      followedName: meta.followedName,
      followedPhoto: meta.followedPhoto,
      createdAt: serverTimestamp(),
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

function followDocToRelation(id: string, data: Record<string, unknown>): FollowRelation {
  return {
    id,
    followerId: String(data.followerId || ""),
    followerName: String(data.followerName || "Unknown"),
    followerPhoto: String(data.followerPhoto || ""),
    followedId: String(data.followedId || ""),
    followedName: String(data.followedName || "Unknown"),
    followedPhoto: String(data.followedPhoto || ""),
    createdAt: tsToDate(data.createdAt),
  };
}

export function subscribeFollowers(
  userId: string,
  callback: (relations: FollowRelation[]) => void
): Unsubscribe {
  const firestore = ensureDb();
  const q = query(collection(firestore, "follows"), where("followedId", "==", userId));
  return onSnapshot(q, (snap) => {
    const rows = snap.docs
      .map((d) => followDocToRelation(d.id, d.data()))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    callback(rows);
  });
}

export function subscribeFollowing(
  userId: string,
  callback: (relations: FollowRelation[]) => void
): Unsubscribe {
  const firestore = ensureDb();
  const q = query(collection(firestore, "follows"), where("followerId", "==", userId));
  return onSnapshot(q, (snap) => {
    const rows = snap.docs
      .map((d) => followDocToRelation(d.id, d.data()))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    callback(rows);
  });
}

export function subscribeFollowCounts(
  callback: (counts: Record<string, { followers: number; following: number }>) => void
): Unsubscribe {
  const firestore = ensureDb();
  return onSnapshot(collection(firestore, "follows"), (snap) => {
    const counts: Record<string, { followers: number; following: number }> = {};

    const ensure = (uid: string) => {
      if (!counts[uid]) {
        counts[uid] = { followers: 0, following: 0 };
      }
      return counts[uid];
    };

    for (const row of snap.docs) {
      const data = row.data();
      const followerId = String(data.followerId || "");
      const followedId = String(data.followedId || "");
      if (followerId) ensure(followerId).following += 1;
      if (followedId) ensure(followedId).followers += 1;
    }

    callback(counts);
  });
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
        content: data.encrypted ? "" : (data.content || ""),
        encrypted: data.encrypted || false,
        ciphertext: data.ciphertext || undefined,
        iv: data.iv || undefined,
        senderPublicKey: data.senderPublicKey || undefined,
        recipientPublicKey: data.recipientPublicKey || undefined,
        attachmentUrl: data.attachmentUrl || undefined,
        attachmentType: data.attachmentType || undefined,
        timestamp: tsToDate(data.timestamp),
      } as DirectMessage;
    });
    callback(messages);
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
    previewText?: string;
  }
) {
  const firestore = ensureDb();
  const plainContent = payload.content || "";
  const previewText = payload.previewText || plainContent || (payload.attachmentUrl ? "Sent an image" : "Encrypted message");
  await addDoc(
    collection(firestore, "conversations", conversationId, "messages"),
    {
      senderId,
      content: payload.encryptedPayload ? "" : plainContent,
      encrypted: !!payload.encryptedPayload,
      ...(payload.encryptedPayload && {
        ciphertext: payload.encryptedPayload.ciphertext,
        iv: payload.encryptedPayload.iv,
        senderPublicKey: payload.encryptedPayload.senderPublicKey,
        recipientPublicKey: payload.encryptedPayload.recipientPublicKey,
      }),
      ...(payload.attachmentUrl && { attachmentUrl: payload.attachmentUrl }),
      ...(payload.attachmentType && { attachmentType: payload.attachmentType }),
      timestamp: serverTimestamp(),
    }
  );

  const convoRef = doc(firestore, "conversations", conversationId);
  const convoSnap = await getDoc(convoRef);
  if (!convoSnap.exists()) return;
  const convoData = convoSnap.data() as Record<string, unknown>;
  const participants = (convoData.participants as string[]) || [];
  const currentUnread = (convoData.unreadCounts as Record<string, number>) || {};
  const nextUnread: Record<string, number> = { ...currentUnread };
  for (const participantId of participants) {
    if (participantId === senderId) {
      nextUnread[participantId] = 0;
    } else {
      nextUnread[participantId] = (nextUnread[participantId] || 0) + 1;
    }
  }

  await updateDoc(convoRef, {
    lastMessage: previewText,
    lastMessageTime: serverTimestamp(),
    unreadCounts: nextUnread,
  });
}

export async function markConversationRead(conversationId: string, userId: string) {
  const firestore = ensureDb();
  const convoRef = doc(firestore, "conversations", conversationId);
  const convoSnap = await getDoc(convoRef);
  if (!convoSnap.exists()) return;
  const convoData = convoSnap.data() as Record<string, unknown>;
  const currentUnread = (convoData.unreadCounts as Record<string, number>) || {};
  if ((currentUnread[userId] || 0) === 0) return;
  const nextUnread = { ...currentUnread, [userId]: 0 };
  await updateDoc(convoRef, { unreadCounts: nextUnread });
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

export async function getConversation(conversationId: string): Promise<{
  id: string;
  participants: string[];
  participantNames: Record<string, string>;
  participantPhotos: Record<string, string>;
} | null> {
  const firestore = ensureDb();
  const snap = await getDoc(doc(firestore, "conversations", conversationId));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    id: snap.id,
    participants: (data.participants as string[]) || [],
    participantNames: (data.participantNames as Record<string, string>) || {},
    participantPhotos: (data.participantPhotos as Record<string, string>) || {},
  };
}

// ─── CALLS (WEBRTC SIGNALING) ───────────────────────────

const CONVERSATION_CALL_PREFIX = "conv";

type ParsedCallRef =
  | { mode: "global"; callId: string }
  | { mode: "conversation"; callId: string; conversationId: string };

function parseCallRef(value: string): ParsedCallRef {
  const parts = value.split(":");
  if (parts.length === 3 && parts[0] === CONVERSATION_CALL_PREFIX) {
    return { mode: "conversation", conversationId: parts[1], callId: parts[2] };
  }
  return { mode: "global", callId: value };
}

function toConversationCallRef(conversationId: string, callId: string): string {
  return `${CONVERSATION_CALL_PREFIX}:${conversationId}:${callId}`;
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = "code" in err ? String((err as { code?: unknown }).code || "") : "";
  const message = "message" in err ? String((err as { message?: unknown }).message || "") : "";
  return code === "permission-denied" || /insufficient permissions|permission denied/i.test(message);
}

function callDocToSession(id: string, data: Record<string, unknown>): CallSession {
  return {
    id,
    conversationId: String(data.conversationId || ""),
    callerId: String(data.callerId || ""),
    calleeId: String(data.calleeId || ""),
    type: (data.type as CallSession["type"]) || "audio",
    status: (data.status as CallSession["status"]) || "ringing",
    offer: (data.offer as RTCSessionDescriptionInit | undefined) || undefined,
    answer: (data.answer as RTCSessionDescriptionInit | undefined) || undefined,
    createdAt: tsToDate(data.createdAt),
    answeredAt: data.answeredAt ? tsToDate(data.answeredAt) : undefined,
    endedAt: data.endedAt ? tsToDate(data.endedAt) : undefined,
    endedBy: data.endedBy ? String(data.endedBy) : undefined,
  };
}

function conversationDocToSession(conversationId: string, data: Record<string, unknown>): CallSession | null {
  const activeCall = data.activeCall as Record<string, unknown> | undefined;
  if (!activeCall) return null;
  const localCallId = String(activeCall.callId || "");
  if (!localCallId) return null;
  return {
    id: toConversationCallRef(conversationId, localCallId),
    conversationId,
    callerId: String(activeCall.callerId || ""),
    calleeId: String(activeCall.calleeId || ""),
    type: (activeCall.type as CallSession["type"]) || "audio",
    status: (activeCall.status as CallSession["status"]) || "ringing",
    offer: (activeCall.offer as RTCSessionDescriptionInit | undefined) || undefined,
    answer: (activeCall.answer as RTCSessionDescriptionInit | undefined) || undefined,
    createdAt: tsToDate(activeCall.createdAt),
    answeredAt: activeCall.answeredAt ? tsToDate(activeCall.answeredAt) : undefined,
    endedAt: activeCall.endedAt ? tsToDate(activeCall.endedAt) : undefined,
    endedBy: activeCall.endedBy ? String(activeCall.endedBy) : undefined,
  };
}

export async function createCallOffer(input: {
  conversationId: string;
  callerId: string;
  calleeId: string;
  type: "audio" | "video";
  offer: RTCSessionDescriptionInit;
}): Promise<string> {
  const firestore = ensureDb();
  const offer = normalizeSessionDescription(input.offer);
  try {
    const ref = await addDoc(collection(firestore, "calls"), {
      conversationId: input.conversationId,
      callerId: input.callerId,
      calleeId: input.calleeId,
      type: input.type,
      status: "ringing",
      offer,
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    if (!isPermissionDeniedError(err)) throw err;
    const localCallId = doc(collection(firestore, "conversations")).id;
    await updateDoc(doc(firestore, "conversations", input.conversationId), {
      activeCall: {
        callId: localCallId,
        callerId: input.callerId,
        calleeId: input.calleeId,
        type: input.type,
        status: "ringing",
        offer,
        createdAt: serverTimestamp(),
      },
    });
    return toConversationCallRef(input.conversationId, localCallId);
  }
}

export async function answerCall(callId: string, answer: RTCSessionDescriptionInit) {
  const firestore = ensureDb();
  const normalizedAnswer = normalizeSessionDescription(answer);
  const parsed = parseCallRef(callId);
  if (parsed.mode === "global") {
    await updateDoc(doc(firestore, "calls", parsed.callId), {
      answer: normalizedAnswer,
      status: "active",
      answeredAt: serverTimestamp(),
    });
    return;
  }
  const convoRef = doc(firestore, "conversations", parsed.conversationId);
  const convoSnap = await getDoc(convoRef);
  if (!convoSnap.exists()) return;
  const data = convoSnap.data() as Record<string, unknown>;
  const activeCall = data.activeCall as Record<string, unknown> | undefined;
  if (!activeCall || String(activeCall.callId || "") !== parsed.callId) return;
  await updateDoc(convoRef, {
    "activeCall.answer": normalizedAnswer,
    "activeCall.status": "active",
    "activeCall.answeredAt": serverTimestamp(),
  });
}

export async function endCall(callId: string, endedBy: string, status: "ended" | "declined" = "ended") {
  const firestore = ensureDb();
  const parsed = parseCallRef(callId);
  if (parsed.mode === "global") {
    await updateDoc(doc(firestore, "calls", parsed.callId), {
      status,
      endedBy,
      endedAt: serverTimestamp(),
    });
    return;
  }
  const convoRef = doc(firestore, "conversations", parsed.conversationId);
  const convoSnap = await getDoc(convoRef);
  if (!convoSnap.exists()) return;
  const data = convoSnap.data() as Record<string, unknown>;
  const activeCall = data.activeCall as Record<string, unknown> | undefined;
  if (!activeCall || String(activeCall.callId || "") !== parsed.callId) return;
  await updateDoc(convoRef, {
    "activeCall.status": status,
    "activeCall.endedBy": endedBy,
    "activeCall.endedAt": serverTimestamp(),
  });
}

export function subscribeCall(callId: string, callback: (call: CallSession | null) => void): Unsubscribe {
  const firestore = ensureDb();
  const parsed = parseCallRef(callId);
  if (parsed.mode === "global") {
    return onSnapshot(doc(firestore, "calls", parsed.callId), (snap) => {
      if (!snap.exists()) {
        callback(null);
        return;
      }
      callback(callDocToSession(snap.id, snap.data() as Record<string, unknown>));
    });
  }
  return onSnapshot(doc(firestore, "conversations", parsed.conversationId), (snap) => {
    if (!snap.exists()) {
      callback(null);
      return;
    }
    const data = snap.data() as Record<string, unknown>;
    const session = conversationDocToSession(parsed.conversationId, data);
    if (!session || parseCallRef(session.id).callId !== parsed.callId) {
      callback(null);
      return;
    }
    callback(session);
  });
}

export function subscribeIncomingCalls(
  userId: string,
  callback: (calls: CallSession[]) => void
): Unsubscribe {
  const firestore = ensureDb();
  let globalCalls: CallSession[] = [];
  let conversationCalls: CallSession[] = [];

  const emit = () => {
    const merged = [...globalCalls, ...conversationCalls]
      .filter((c) => c.calleeId === userId && c.status === "ringing")
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    callback(merged);
  };

  const unsubGlobal = onSnapshot(
    query(collection(firestore, "calls"), where("calleeId", "==", userId)),
    (snap) => {
      globalCalls = snap.docs.map((d) => callDocToSession(d.id, d.data()));
      emit();
    },
    () => {
      // If /calls is not allowed in deployed rules yet, keep conversation-doc fallback active.
      globalCalls = [];
      emit();
    }
  );

  const unsubConversation = onSnapshot(
    query(collection(firestore, "conversations"), where("participants", "array-contains", userId)),
    (snap) => {
      conversationCalls = snap.docs
        .map((d) => conversationDocToSession(d.id, d.data() as Record<string, unknown>))
        .filter((c): c is CallSession => Boolean(c));
      emit();
    },
    () => {
      conversationCalls = [];
      emit();
    }
  );

  return () => {
    unsubGlobal();
    unsubConversation();
  };
}

export async function addCallCandidate(
  callId: string,
  role: "caller" | "callee",
  candidate: RTCIceCandidateInit
) {
  const firestore = ensureDb();
  const parsed = parseCallRef(callId);
  if (parsed.mode === "conversation") {
    // Conversation-doc fallback uses full SDP exchange and does not require trickle candidates.
    return;
  }
  const path = role === "caller" ? "callerCandidates" : "calleeCandidates";
  await addDoc(collection(firestore, "calls", parsed.callId, path), {
    candidate,
    createdAt: serverTimestamp(),
  });
}

export function subscribeCallCandidates(
  callId: string,
  role: "caller" | "callee",
  callback: (candidate: RTCIceCandidateInit) => void
): Unsubscribe {
  const firestore = ensureDb();
  const parsed = parseCallRef(callId);
  if (parsed.mode === "conversation") {
    return () => {};
  }
  const path = role === "caller" ? "callerCandidates" : "calleeCandidates";
  const q = query(collection(firestore, "calls", parsed.callId, path), orderBy("createdAt", "asc"));
  return onSnapshot(q, (snap) => {
    for (const change of snap.docChanges()) {
      if (change.type === "added") {
        const data = change.doc.data();
        if (data.candidate) callback(data.candidate as RTCIceCandidateInit);
      }
    }
  });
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
