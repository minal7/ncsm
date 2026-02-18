"use client";

import { useState, useEffect, useCallback } from "react";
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

  useEffect(() => {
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
      if (currentUser) {
        const following = await checkFollowing(currentUser.uid, uid);
        setIsFollowing(following);
      }
      setLoading(false);
    };
    load();
  }, [useFirebase, uid, currentUser]);

  const toggleFollow = useCallback(async () => {
    if (!useFirebase || !currentUser) {
      setIsFollowing((prev) => !prev);
      if (profile) {
        setProfile({
          ...profile,
          followersCount: isFollowing
            ? profile.followersCount - 1
            : profile.followersCount + 1,
        });
      }
      return;
    }
    const nowFollowing = await firestoreToggleFollow(currentUser.uid, uid);
    setIsFollowing(nowFollowing);
    if (profile) {
      setProfile({
        ...profile,
        followersCount: nowFollowing
          ? profile.followersCount + 1
          : profile.followersCount - 1,
      });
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
