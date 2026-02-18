import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCredential,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type User,
  type Auth,
} from "firebase/auth";
import {
  getFirestore,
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
  type DocumentData,
  type Firestore,
} from "firebase/firestore";
import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL,
  type FirebaseStorage,
} from "firebase/storage";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "",
};

const isConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

let app: FirebaseApp | undefined;
let auth: Auth | undefined;
let db: Firestore | undefined;
let storage: FirebaseStorage | undefined;
let googleProvider: GoogleAuthProvider | undefined;

if (isConfigured) {
  app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
  auth = getAuth(app);
  db = getFirestore(app);
  storage = getStorage(app);
  googleProvider = new GoogleAuthProvider();
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, errorMessage: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(errorMessage));
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export async function signInWithGoogle(): Promise<User | null> {
  if (!auth || !googleProvider) {
    console.warn("Firebase is not configured. Using demo mode.");
    return null;
  }
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signInWithGoogleIdToken(idToken: string): Promise<User | null> {
  if (!auth) {
    console.warn("Firebase is not configured. Using demo mode.");
    return null;
  }
  const credential = GoogleAuthProvider.credential(idToken);
  const result = await signInWithCredential(auth, credential);
  return result.user;
}

export async function signInWithGoogleAccessToken(accessToken: string): Promise<User | null> {
  if (!auth) {
    console.warn("Firebase is not configured. Using demo mode.");
    return null;
  }
  const credential = GoogleAuthProvider.credential(null, accessToken);
  const result = await signInWithCredential(auth, credential);
  return result.user;
}

export async function signOut() {
  if (!auth) {
    console.warn("Firebase is not configured.");
    return;
  }
  await firebaseSignOut(auth);
}

export function onAuthChanged(callback: (user: User | null) => void) {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export async function uploadImage(file: File, path: string): Promise<string> {
  if (!storage) throw new Error("Firebase Storage is not configured.");
  if (!firebaseConfig.storageBucket) {
    throw new Error("Firebase Storage bucket is not configured.");
  }
  const lowerName = file.name.toLowerCase();
  const inferredType =
    file.type ||
    (lowerName.endsWith(".png")
      ? "image/png"
      : lowerName.endsWith(".webp")
      ? "image/webp"
      : lowerName.endsWith(".gif")
      ? "image/gif"
      : "image/jpeg");
  const storageRef = ref(storage, path);
  await withTimeout(
    uploadBytes(storageRef, file, {
      contentType: inferredType,
      cacheControl: "public,max-age=31536000",
    }),
    45000,
    "Image upload timed out. Check your network and storage rules."
  );
  return withTimeout(
    getDownloadURL(storageRef),
    15000,
    "Upload finished but download URL could not be fetched."
  );
}

export {
  app,
  auth,
  db,
  storage,
  googleProvider,
  isConfigured,
  onAuthStateChanged,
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
  type User,
  type DocumentData,
};
