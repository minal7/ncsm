import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCredential,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  updateProfile as firebaseUpdateProfile,
  reload as reloadAuthUser,
  connectAuthEmulator,
  type User,
  type Auth,
} from "firebase/auth";
import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL,
  connectStorageEmulator,
  type FirebaseStorage,
} from "firebase/storage";

const useEmulator =
  process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATOR === "true" ||
  process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATOR === "1";

const emulatorHost = process.env.NEXT_PUBLIC_FIREBASE_EMULATOR_HOST || "localhost";

const firebaseConfig = useEmulator
  ? {
      apiKey: "demo-key",
      authDomain: `${emulatorHost}:9099`,
      projectId:
        process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "ncsm-dev",
      storageBucket: "demo-bucket",
      messagingSenderId: "0",
      appId: "demo-app",
    }
  : {
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "",
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "",
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "",
      storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "",
      messagingSenderId:
        process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
      appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "",
    };

const isConfigured =
  useEmulator || Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

let app: FirebaseApp | undefined;
let auth: Auth | undefined;
let storage: FirebaseStorage | undefined;
let googleProvider: GoogleAuthProvider | undefined;

if (isConfigured) {
  app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
  auth = getAuth(app);
  storage = getStorage(app);
  googleProvider = new GoogleAuthProvider();

  if (useEmulator) {
    try {
      connectAuthEmulator(auth, `http://${emulatorHost}:9099`, {
        disableWarnings: true,
      });
    } catch {
      // Ignore re-connect errors during Fast Refresh.
    }
    try {
      connectStorageEmulator(storage, emulatorHost, 9199);
    } catch {
      // Ignore re-connect errors during Fast Refresh.
    }
  }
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

function normalizeBucketName(value: string): string {
  return value.replace(/^gs:\/\//, "").trim();
}

function isBucketConfigError(err: unknown): boolean {
  const code = err && typeof err === "object" && "code" in err
    ? String((err as { code?: unknown }).code || "")
    : "";
  const msg = err instanceof Error ? err.message : String(err || "");
  return (
    code === "storage/no-default-bucket" ||
    code === "storage/invalid-url" ||
    code === "storage/bucket-not-found" ||
    /bucket|no-default-bucket|invalid-url|not found/i.test(msg)
  );
}

function describeUploadError(err: unknown): string {
  if (err && typeof err === "object") {
    const code = "code" in err ? String((err as { code?: unknown }).code || "") : "";
    const message = "message" in err ? String((err as { message?: unknown }).message || "") : "";
    if (code || message) {
      return [code, message].filter(Boolean).join(": ");
    }
  }
  if (err instanceof Error) return err.message;
  return "unknown upload error";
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

export function getCurrentAuthUser(): User | null {
  if (!auth) return null;
  return auth.currentUser;
}

export async function updateAuthProfile(data: { displayName?: string; photoURL?: string }): Promise<User> {
  if (!auth || !auth.currentUser) {
    throw new Error("No authenticated user to update.");
  }
  await firebaseUpdateProfile(auth.currentUser, data);
  await reloadAuthUser(auth.currentUser);
  return auth.currentUser;
}

export async function uploadImage(file: File, path: string): Promise<string> {
  if (!storage) throw new Error("Firebase Storage is not configured.");
  if (!app) throw new Error("Firebase app is not initialized.");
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
  const configuredBucket = normalizeBucketName(firebaseConfig.storageBucket);
  const firebasestorageBucket = normalizeBucketName(`${firebaseConfig.projectId}.firebasestorage.app`);
  const appspotBucket = normalizeBucketName(`${firebaseConfig.projectId}.appspot.com`);
  const candidateBuckets = Array.from(new Set([configuredBucket, firebasestorageBucket, appspotBucket].filter(Boolean)));

  let lastError: unknown = null;
  for (let idx = 0; idx < candidateBuckets.length; idx += 1) {
    const bucket = candidateBuckets[idx];
    const targetStorage = bucket === configuredBucket ? storage : getStorage(app, `gs://${bucket}`);
    const storageRef = ref(targetStorage, path);
    try {
      await withTimeout(
        uploadBytes(storageRef, file, {
          contentType: inferredType,
          cacheControl: "public,max-age=31536000",
        }),
        120000,
        `Image upload timed out for bucket ${bucket}.`
      );
      return await withTimeout(
        getDownloadURL(storageRef),
        30000,
        `Upload finished but URL fetch timed out for bucket ${bucket}.`
      );
    } catch (err) {
      lastError = err;
      // Only try another bucket when the current failure indicates a bucket naming/config mismatch.
      // Do not mask auth/rules/network errors with fallback attempts.
      const hasAnotherCandidate = idx < candidateBuckets.length - 1;
      if (!hasAnotherCandidate || !isBucketConfigError(err)) {
        break;
      }
    }
  }

  throw new Error(
    `Image upload failed. ${describeUploadError(lastError)}. ` +
      `Verify Firebase Storage is enabled, the storage bucket name is correct, and rules allow authenticated uploads.`
  );
}

export {
  app,
  auth,
  storage,
  googleProvider,
  isConfigured,
  onAuthStateChanged,
  type User,
};
