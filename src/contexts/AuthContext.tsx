"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  ReactNode,
} from "react";
import {
  signInWithGoogle,
  signInWithGoogleIdToken,
  signInWithGoogleAccessToken,
  signOut,
  onAuthChanged,
  updateAuthProfile,
  getCurrentAuthUser,
  isConfigured,
  type User,
} from "@/lib/firebase";
import {
  clearFirestoreClientCache,
  createOrUpdateUser,
  getUser,
  syncUserProfileReferences,
} from "@/lib/firestore";
import { ensureLocalE2EEKeyPair } from "@/lib/e2ee";

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signingIn: boolean;
  signIn: () => Promise<{ user: User | null; isNew: boolean }>;
  signInWithToken: (idToken: string) => Promise<{ user: User | null; isNew: boolean }>;
  signInWithAccessToken: (accessToken: string) => Promise<{ user: User | null; isNew: boolean }>;
  logOut: () => Promise<void>;
  isDemoMode: boolean;
  setDemoMode: (demo: boolean) => void;
  isFirebaseConfigured: boolean;
  isNewUser: boolean;
  setIsNewUser: (val: boolean) => void;
  authError: string | null;
  refreshUserFromProfile: (data: { displayName?: string; photoURL?: string }) => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  signingIn: false,
  signIn: async () => ({ user: null, isNew: false }),
  signInWithToken: async () => ({ user: null, isNew: false }),
  signInWithAccessToken: async () => ({ user: null, isNew: false }),
  logOut: async () => {},
  isDemoMode: false,
  setDemoMode: () => {},
  isFirebaseConfigured: false,
  isNewUser: false,
  setIsNewUser: () => {},
  authError: null,
  refreshUserFromProfile: async () => {},
});

function cloneUser(user: User): User {
  return Object.assign(Object.create(Object.getPrototypeOf(user)), user) as User;
}

async function syncUserProfile(firebaseUser: User): Promise<boolean> {
  try {
    const existingProfile = await getUser(firebaseUser.uid);
    const profileIsNew = !existingProfile;
    const displayName = (existingProfile?.displayName ?? firebaseUser.displayName ?? "").trim() || "User";
    const photoURL = existingProfile?.photoURL ?? firebaseUser.photoURL ?? "";
    const shouldSyncReferences =
      !profileIsNew &&
      ((existingProfile?.displayName ?? "").trim() !== displayName ||
        (existingProfile?.photoURL ?? "") !== photoURL);

    await createOrUpdateUser(firebaseUser.uid, {
      uid: firebaseUser.uid,
      displayName,
      email: firebaseUser.email || "",
      photoURL,
      ...(profileIsNew
        ? { joinedAt: new Date(), followersCount: 0, followingCount: 0, carsCount: 0 }
        : {}),
    });
    if (shouldSyncReferences) {
      void syncUserProfileReferences(firebaseUser.uid, {
        displayName,
        photoURL,
      }).catch(() => {});
    }

    if (
      (firebaseUser.displayName || "") !== displayName ||
      (firebaseUser.photoURL || "") !== photoURL
    ) {
      await updateAuthProfile({ displayName, photoURL }).catch(() => {});
    }

    return profileIsNew;
  } catch (err) {
    console.error("Failed to sync user profile:", err);
    return false;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(isConfigured);
  const [signingIn, setSigningIn] = useState(false);
  const [isDemoMode, setDemoMode] = useState(!isConfigured);
  const [isNewUser, setIsNewUser] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const cacheUserRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isConfigured) return;

    const unsubscribe = onAuthChanged((firebaseUser) => {
      const nextUid = firebaseUser?.uid || null;
      if (cacheUserRef.current !== nextUid) {
        clearFirestoreClientCache();
        cacheUserRef.current = nextUid;
      }
      setUser(firebaseUser ? cloneUser(firebaseUser) : null);
      setLoading(false);
      if (!firebaseUser) return;
      void syncUserProfile(firebaseUser)
        .then(() => {
          const latestUser = getCurrentAuthUser() || firebaseUser;
          setUser(cloneUser(latestUser));
        })
        .catch(() => {});
    });
    return () => unsubscribe();
  }, []);

  const userId = user?.uid;
  useEffect(() => {
    if (!isConfigured || !userId) return;
    let cancelled = false;
    const syncE2EEKey = async () => {
      try {
        const { publicKey } = await ensureLocalE2EEKeyPair(userId);
        if (cancelled) return;
        await createOrUpdateUser(userId, { e2eePublicKey: publicKey });
      } catch {
        // Encryption key sync is best effort.
      }
    };
    syncE2EEKey();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const signIn = useCallback(async (): Promise<{ user: User | null; isNew: boolean }> => {
    if (!isConfigured) {
      setDemoMode(true);
      return { user: null, isNew: false };
    }
    setSigningIn(true);
    setAuthError(null);
    try {
      const firebaseUser = await signInWithGoogle();
      if (firebaseUser) {
        const profileIsNew = await syncUserProfile(firebaseUser);
        const latestUser = getCurrentAuthUser() || firebaseUser;
        setUser(cloneUser(latestUser));
        setIsNewUser(profileIsNew);
        setSigningIn(false);
        return { user: latestUser, isNew: profileIsNew };
      }
      setSigningIn(false);
      return { user: null, isNew: false };
    } catch (error: unknown) {
      setSigningIn(false);
      const err = error as { code?: string; message?: string };
      if (
        err.code === "auth/popup-closed-by-user" ||
        err.code === "auth/cancelled-popup-request"
      ) {
        return { user: null, isNew: false };
      }
      if (err.code === "auth/popup-blocked") {
        setAuthError(
          "Popup was blocked by your browser. Please allow popups for this site and try again."
        );
        return { user: null, isNew: false };
      }
      setAuthError(err.message || "Sign in failed. Please try again.");
      console.error("Sign in error:", error);
      return { user: null, isNew: false };
    }
  }, []);

  const signInWithToken = useCallback(
    async (idToken: string): Promise<{ user: User | null; isNew: boolean }> => {
      if (!isConfigured) {
        setDemoMode(true);
        return { user: null, isNew: false };
      }
      setSigningIn(true);
      setAuthError(null);
      try {
        const firebaseUser = await signInWithGoogleIdToken(idToken);
        if (firebaseUser) {
          const profileIsNew = await syncUserProfile(firebaseUser);
          const latestUser = getCurrentAuthUser() || firebaseUser;
          setUser(cloneUser(latestUser));
          setIsNewUser(profileIsNew);
          setSigningIn(false);
          return { user: latestUser, isNew: profileIsNew };
        }
        setSigningIn(false);
        return { user: null, isNew: false };
      } catch (error: unknown) {
        setSigningIn(false);
        const err = error as { message?: string };
        setAuthError(err.message || "Sign in failed. Please try again.");
        console.error("Token sign in error:", error);
        return { user: null, isNew: false };
      }
    },
    []
  );

  const signInWithAccessTokenCb = useCallback(
    async (accessToken: string): Promise<{ user: User | null; isNew: boolean }> => {
      if (!isConfigured) {
        setDemoMode(true);
        return { user: null, isNew: false };
      }
      setSigningIn(true);
      setAuthError(null);
      try {
        const firebaseUser = await signInWithGoogleAccessToken(accessToken);
        if (firebaseUser) {
          const profileIsNew = await syncUserProfile(firebaseUser);
          const latestUser = getCurrentAuthUser() || firebaseUser;
          setUser(cloneUser(latestUser));
          setIsNewUser(profileIsNew);
          setSigningIn(false);
          return { user: latestUser, isNew: profileIsNew };
        }
        setSigningIn(false);
        return { user: null, isNew: false };
      } catch (error: unknown) {
        setSigningIn(false);
        const err = error as { message?: string };
        setAuthError(err.message || "Sign in failed. Please try again.");
        console.error("Access token sign in error:", error);
        return { user: null, isNew: false };
      }
    },
    []
  );

  const logOut = useCallback(async () => {
    try {
      clearFirestoreClientCache();
      await signOut();
      setUser(null);
      setDemoMode(false);
      setIsNewUser(false);
      setAuthError(null);
    } catch (error) {
      console.error("Sign out error:", error);
    } finally {
      clearFirestoreClientCache();
    }
  }, []);

  const refreshUserFromProfile = useCallback(
    async (data: { displayName?: string; photoURL?: string }) => {
      if (!isConfigured || !userId) return;
      const refreshed = await updateAuthProfile(data);
      setUser(cloneUser(refreshed));
    },
    [userId]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signingIn,
        signIn,
        signInWithToken,
        signInWithAccessToken: signInWithAccessTokenCb,
        logOut,
        isDemoMode,
        setDemoMode,
        isFirebaseConfigured: isConfigured,
        isNewUser,
        setIsNewUser,
        authError,
        refreshUserFromProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
