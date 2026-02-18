"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import {
  getUser,
  toggleFollow as firestoreToggleFollow,
  checkFollowing,
  createOrUpdateUser,
} from "@/lib/firestore";
import { mockUsers, mockCars, mockPosts } from "@/lib/mock-data";
import type { User, Car, Post } from "@/types";

export function useUserProfile(uid: string) {
  const { user: currentUser, isDemoMode } = useAuth();
  const [profile, setProfile] = useState<User | null>(null);
  const [userCars, setUserCars] = useState<Car[]>([]);
  const [userPosts, setUserPosts] = useState<Post[]>([]);
  const [isFollowing, setIsFollowing] = useState(false);
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && !isDemoMode && !!currentUser;
  const toggledFollowRef = useRef(false);

  useEffect(() => {
    if (!uid) {
      setProfile(null);
      setLoading(false);
      return;
    }
    if (!useFirebase) {
      const mockUser = mockUsers.find((u) => u.uid === uid) || null;
      setProfile(mockUser);
      setUserCars(mockCars.filter((c) => c.ownerId === uid));
      setUserPosts(mockPosts.filter((p) => p.authorId === uid));
      setLoading(false);
      return;
    }

    const load = async () => {
      setLoading(true);
      const userData = await getUser(uid);
      setProfile(userData);
      const currentUid = currentUser?.uid;
      if (currentUid) {
        const following = await checkFollowing(currentUid, uid);
        if (!toggledFollowRef.current) setIsFollowing(following);
      }
      setLoading(false);
    };
    load();
    // Only re-fetch when viewed user or logged-in user identity changes, not on every auth context re-render
  }, [useFirebase, uid, currentUser?.uid]);

  const toggleFollow = useCallback(async () => {
    const wasFollowing = isFollowing;
    toggledFollowRef.current = true;
    setIsFollowing(!wasFollowing);
    if (profile) {
      setProfile({
        ...profile,
        followersCount: wasFollowing
          ? profile.followersCount - 1
          : profile.followersCount + 1,
      });
    }

    if (!useFirebase || !currentUser) {
      toggledFollowRef.current = false;
      return;
    }

    try {
      const serverResult = await firestoreToggleFollow(currentUser.uid, uid);
      if (serverResult !== !wasFollowing) {
        setIsFollowing(serverResult);
        if (profile) {
          setProfile((prev) =>
            prev
              ? {
                  ...prev,
                  followersCount: serverResult
                    ? prev.followersCount + 1
                    : prev.followersCount - 1,
                }
              : prev
          );
        }
      }
      toggledFollowRef.current = false;
    } catch {
      setIsFollowing(wasFollowing);
      if (profile) {
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                followersCount: wasFollowing
                  ? prev.followersCount + 1
                  : prev.followersCount - 1,
              }
            : prev
        );
      }
      toggledFollowRef.current = false;
    }
  }, [useFirebase, currentUser, uid, isFollowing, profile]);

  const updateProfile = useCallback(
    async (data: Partial<User>) => {
      if (!useFirebase || !currentUser) return;
      await createOrUpdateUser(currentUser.uid, data);
      if (profile) setProfile({ ...profile, ...data });
    },
    [useFirebase, currentUser, profile]
  );

  return { profile, userCars, userPosts, isFollowing, loading, toggleFollow, updateProfile };
}
