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

const DEMO_MODE_KEY = "ncsm:demo-mode";

function storedDemoMode(): boolean {
  try {
    return window.localStorage.getItem(DEMO_MODE_KEY) === "1";
  } catch {
    return false;
  }
}

function cloneUser(user: User): User {
  return Object.assign(Object.create(Object.getPrototypeOf(user)), user) as User;
}

async function syncUserProfile(firebaseUser: User): Promise<boolean> {
  try {
    const existingProfile = await getUser(firebaseUser.uid);
    if (getCurrentAuthUser()?.uid !== firebaseUser.uid) return false;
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
      getCurrentAuthUser()?.uid === firebaseUser.uid &&
      ((firebaseUser.displayName || "") !== displayName ||
        (firebaseUser.photoURL || "") !== photoURL)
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
  const [isDemoMode, setDemoState] = useState(false);
  const [isNewUser, setIsNewUser] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const cacheUserRef = useRef<string | null>(null);
  const profileSyncRef = useRef<{ uid: string; result: Promise<boolean> } | null>(null);

  const setDemoMode = useCallback((enabled: boolean) => {
    setDemoState(enabled);
    try {
      if (enabled) window.localStorage.setItem(DEMO_MODE_KEY, "1");
      else window.localStorage.removeItem(DEMO_MODE_KEY);
    } catch {
      // The current view still works when browser storage is unavailable.
    }
  }, []);

  const syncSignedInUser = useCallback(async (firebaseUser: User) => {
    if (cacheUserRef.current !== firebaseUser.uid) {
      clearFirestoreClientCache();
      cacheUserRef.current = firebaseUser.uid;
    }
    if (profileSyncRef.current?.uid !== firebaseUser.uid) {
      profileSyncRef.current = {
        uid: firebaseUser.uid,
        result: syncUserProfile(firebaseUser),
      };
    }
    const sync = profileSyncRef.current;
    const profileIsNew = await sync.result;
    const latestUser = getCurrentAuthUser();
    if (profileSyncRef.current !== sync || latestUser?.uid !== firebaseUser.uid) {
      return { user: null, isNew: false };
    }
    setDemoMode(false);
    setUser(cloneUser(latestUser));
    return { user: latestUser, isNew: profileIsNew };
  }, [setDemoMode]);

  useEffect(() => {
    const unsubscribe = onAuthChanged((firebaseUser) => {
      if (!firebaseUser) {
        if (cacheUserRef.current) clearFirestoreClientCache();
        cacheUserRef.current = null;
        profileSyncRef.current = null;
        setUser(null);
        setIsNewUser(false);
        setDemoState(storedDemoMode());
        setLoading(false);
        return;
      }
      void syncSignedInUser(firebaseUser).then((result) => {
        if (result.user) {
          setIsNewUser(result.isNew);
          setLoading(false);
        }
      });
    });
    return () => unsubscribe();
  }, [syncSignedInUser]);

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
        const result = await syncSignedInUser(firebaseUser);
        setIsNewUser(result.isNew);
        return result;
      }
      return { user: null, isNew: false };
    } catch (error: unknown) {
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
    } finally {
      setSigningIn(false);
    }
  }, [setDemoMode, syncSignedInUser]);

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
          const result = await syncSignedInUser(firebaseUser);
          setIsNewUser(result.isNew);
          return result;
        }
        return { user: null, isNew: false };
      } catch (error: unknown) {
        const err = error as { message?: string };
        setAuthError(err.message || "Sign in failed. Please try again.");
        console.error("Token sign in error:", error);
        return { user: null, isNew: false };
      } finally {
        setSigningIn(false);
      }
    },
    [setDemoMode, syncSignedInUser]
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
          const result = await syncSignedInUser(firebaseUser);
          setIsNewUser(result.isNew);
          return result;
        }
        return { user: null, isNew: false };
      } catch (error: unknown) {
        const err = error as { message?: string };
        setAuthError(err.message || "Sign in failed. Please try again.");
        console.error("Access token sign in error:", error);
        return { user: null, isNew: false };
      } finally {
        setSigningIn(false);
      }
    },
    [setDemoMode, syncSignedInUser]
  );

  const logOut = useCallback(async () => {
    try {
      if (isConfigured) await signOut();
      clearFirestoreClientCache();
      cacheUserRef.current = null;
      profileSyncRef.current = null;
      setUser(null);
      setDemoMode(false);
      setIsNewUser(false);
      setAuthError(null);
    } catch (error) {
      console.error("Sign out error:", error);
      throw error;
    }
  }, [setDemoMode]);

  const refreshUserFromProfile = useCallback(
    async (data: { displayName?: string; photoURL?: string }) => {
      if (!isConfigured || !user?.uid) return;
      const refreshed = await updateAuthProfile(data);
      setUser(cloneUser(refreshed));
    },
    [user]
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
