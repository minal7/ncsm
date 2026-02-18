"use client";

import {
  createContext,
  useContext,
  useEffect,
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
  isConfigured,
  type User,
} from "@/lib/firebase";
import { createOrUpdateUser, getUser } from "@/lib/firestore";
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
});

async function syncUserProfile(firebaseUser: User): Promise<boolean> {
  try {
    const existingProfile = await getUser(firebaseUser.uid);
    const profileIsNew = !existingProfile;

    await createOrUpdateUser(firebaseUser.uid, {
      uid: firebaseUser.uid,
      displayName: firebaseUser.displayName || "User",
      email: firebaseUser.email || "",
      photoURL: firebaseUser.photoURL || "",
      ...(profileIsNew
        ? { joinedAt: new Date(), followersCount: 0, followingCount: 0, carsCount: 0 }
        : {}),
    });

    return profileIsNew;
  } catch (err) {
    console.error("Failed to sync user profile:", err);
    return false;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [isDemoMode, setDemoMode] = useState(false);
  const [isNewUser, setIsNewUser] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (!isConfigured) {
      setLoading(false);
      setDemoMode(true);
      return;
    }

    const unsubscribe = onAuthChanged((firebaseUser) => {
      setUser(firebaseUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!isConfigured || !user) return;
    let cancelled = false;
    const syncE2EEKey = async () => {
      try {
        const { publicKey } = await ensureLocalE2EEKeyPair(user.uid);
        if (cancelled) return;
        await createOrUpdateUser(user.uid, { e2eePublicKey: publicKey });
      } catch {
        // Encryption key sync is best effort.
      }
    };
    syncE2EEKey();
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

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
        setUser(firebaseUser);
        const profileIsNew = await syncUserProfile(firebaseUser);
        setIsNewUser(profileIsNew);
        setSigningIn(false);
        return { user: firebaseUser, isNew: profileIsNew };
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
          setUser(firebaseUser);
          const profileIsNew = await syncUserProfile(firebaseUser);
          setIsNewUser(profileIsNew);
          setSigningIn(false);
          return { user: firebaseUser, isNew: profileIsNew };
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
          setUser(firebaseUser);
          const profileIsNew = await syncUserProfile(firebaseUser);
          setIsNewUser(profileIsNew);
          setSigningIn(false);
          return { user: firebaseUser, isNew: profileIsNew };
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
      await signOut();
      setUser(null);
      setDemoMode(false);
      setIsNewUser(false);
      setAuthError(null);
    } catch (error) {
      console.error("Sign out error:", error);
    }
  }, []);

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
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
