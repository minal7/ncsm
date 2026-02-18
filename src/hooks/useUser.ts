"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import {
  getUser,
  toggleFollow as firestoreToggleFollow,
  createOrUpdateUser,
  subscribeFollowers,
  subscribeFollowing,
  createNotification,
} from "@/lib/firestore";
import { mockUsers, mockCars, mockPosts } from "@/lib/mock-data";
import type { User, Car, Post, FollowRelation } from "@/types";

export function useUserProfile(uid: string) {
  const { user: currentUser, isDemoMode } = useAuth();
  const [profile, setProfile] = useState<User | null>(null);
  const [userCars, setUserCars] = useState<Car[]>([]);
  const [userPosts, setUserPosts] = useState<Post[]>([]);
  const [followers, setFollowers] = useState<FollowRelation[]>([]);
  const [following, setFollowing] = useState<FollowRelation[]>([]);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && !isDemoMode && !!currentUser;
  const toggledFollowRef = useRef(false);

  useEffect(() => {
    if (!uid) {
      setProfile(null);
      setUserCars([]);
      setUserPosts([]);
      setFollowers([]);
      setFollowing([]);
      setIsFollowing(false);
      setLoading(false);
      return;
    }

    if (!useFirebase) {
      const mockUser = mockUsers.find((u) => u.uid === uid) || null;
      setProfile(mockUser);
      setUserCars(mockCars.filter((c) => c.ownerId === uid));
      setUserPosts(mockPosts.filter((p) => p.authorId === uid));
      setFollowers([]);
      setFollowing([]);
      setIsFollowing(false);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const unsubFollowers = subscribeFollowers(uid, (rows) => {
      if (cancelled) return;
      setFollowers(rows);
    });
    const unsubFollowing = subscribeFollowing(uid, (rows) => {
      if (cancelled) return;
      setFollowing(rows);
    });

    getUser(uid)
      .then((userData) => {
        if (cancelled) return;
        setProfile(userData);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      unsubFollowers();
      unsubFollowing();
    };
  }, [uid, useFirebase]);

  useEffect(() => {
    if (!useFirebase || !currentUser || currentUser.uid === uid) {
      setIsFollowing(false);
      return;
    }
    if (toggledFollowRef.current) return;
    setIsFollowing(followers.some((f) => f.followerId === currentUser.uid));
  }, [followers, useFirebase, currentUser, uid]);

  useEffect(() => {
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            followersCount: useFirebase ? followers.length : prev.followersCount,
            followingCount: useFirebase ? following.length : prev.followingCount,
          }
        : prev
    );
  }, [followers.length, following.length, useFirebase]);

  const toggleFollow = useCallback(async () => {
    if (followBusy) return;
    if (!profile) return;
    if (!useFirebase || !currentUser || currentUser.uid === uid) return;

    setFollowBusy(true);
    toggledFollowRef.current = true;
    try {
      const serverResult = await firestoreToggleFollow(currentUser.uid, uid, {
        followerName: currentUser.displayName || "User",
        followerPhoto: currentUser.photoURL || "",
        followedName: profile.displayName || "User",
        followedPhoto: profile.photoURL || "",
      });
      setIsFollowing(serverResult);
      if (serverResult) {
        createNotification({
          userId: uid,
          type: "follow",
          actorId: currentUser.uid,
          actorName: currentUser.displayName || "User",
          actorPhoto: currentUser.photoURL || "",
          message: "started following you",
          targetUrl: `/user/${currentUser.uid}`,
        }).catch(() => {});
      }
    } finally {
      toggledFollowRef.current = false;
      setFollowBusy(false);
    }
  }, [followBusy, profile, useFirebase, currentUser, uid]);

  const updateProfile = useCallback(
    async (data: Partial<User>) => {
      if (!useFirebase || !currentUser) return;
      await createOrUpdateUser(currentUser.uid, data);
      if (profile) setProfile({ ...profile, ...data });
    },
    [useFirebase, currentUser, profile]
  );

  return {
    profile,
    userCars,
    userPosts,
    isFollowing,
    followers,
    following,
    followersCount: useFirebase ? followers.length : (profile?.followersCount || 0),
    followingCount: useFirebase ? following.length : (profile?.followingCount || 0),
    followBusy,
    loading,
    toggleFollow,
    updateProfile,
  };
}
