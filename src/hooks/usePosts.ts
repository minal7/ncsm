"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import {
  subscribePosts,
  createPost,
  toggleLike,
  checkLiked,
  toggleBookmark,
  subscribeBookmarks,
  getUserLikedPostIds,
  getUser,
  subscribeUsers,
} from "@/lib/firestore";
import { deleteDoc, doc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { mockPosts } from "@/lib/mock-data";
import type { Post, User as ProfileUser } from "@/types";
import { useCars } from "@/hooks/useCars";

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, errorMessage: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(errorMessage)), timeoutMs);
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

export function usePosts() {
  const { user, isDemoMode, loading: authLoading, isFirebaseConfigured } = useAuth();
  const [rawPosts, setRawPosts] = useState<Post[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileUser>>({});
  const [loading, setLoading] = useState(true);
  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(new Set());
  const [bookmarkedPostIds, setBookmarkedPostIds] = useState<Set<string>>(new Set());
  const useFirebase = isConfigured && isFirebaseConfigured && !isDemoMode && !!user;
  const useMockData = isDemoMode || !isFirebaseConfigured;
  const { cars } = useCars();

  useEffect(() => {
    if (!useFirebase) return;
    const unsub = subscribeUsers((users) => {
      const next: Record<string, ProfileUser> = {};
      for (const profile of users) {
        next[profile.uid] = profile;
      }
      setProfilesById(next);
    });
    return () => unsub();
  }, [useFirebase]);

  // Enrich posts from live user profiles and resolve flair car IDs.
  const posts = useMemo(() => {
    return rawPosts.map((post) => {
      const profile = profilesById[post.authorId];
      const profileCarTag = profile?.displayCar
        ? {
            make: profile.displayCar.make,
            model: profile.displayCar.model,
            year: profile.displayCar.year,
            ...(profile.displayCar.carId ? { carId: profile.displayCar.carId } : {}),
          }
        : undefined;
      const mapped = {
        ...post,
        authorName: profile?.displayName || post.authorName,
        authorPhoto: profile?.photoURL || post.authorPhoto,
        carTag: profile ? profileCarTag : post.carTag,
      };

      if (mapped.carTag && !mapped.carTag.carId && cars.length > 0) {
        const match = cars.find(
          (c) =>
            c.year === mapped.carTag!.year &&
            c.make === mapped.carTag!.make &&
            c.model === mapped.carTag!.model
        );
        if (match) {
          return { ...mapped, carTag: { ...mapped.carTag, carId: match.id } };
        }
      }
      return mapped;
    });
  }, [rawPosts, cars, profilesById]);

  useEffect(() => {
    if (authLoading && isFirebaseConfigured && !isDemoMode) {
      return;
    }

    if (useMockData) {
      const timer = setTimeout(() => {
        setRawPosts(mockPosts);
        setLoading(false);
      }, 0);
      return () => clearTimeout(timer);
    }

    if (!user) {
      const timer = setTimeout(() => {
        setRawPosts([]);
        setLoading(false);
      }, 0);
      return () => clearTimeout(timer);
    }

    const unsub = subscribePosts((newPosts) => {
      setRawPosts(newPosts);
      setLoading(false);
    });
    return () => unsub();
  }, [authLoading, isFirebaseConfigured, isDemoMode, useMockData, user, useFirebase]);

  useEffect(() => {
    if (!useFirebase || !user) return;

    const unsub = subscribeBookmarks(user.uid, (ids) => {
      setBookmarkedPostIds(new Set(ids));
    });
    return () => unsub();
  }, [useFirebase, user]);

  useEffect(() => {
    if (!useFirebase || !user) return;

    getUserLikedPostIds(user.uid).then((ids) => {
      setLikedPostIds(new Set(ids));
    }).catch(() => { });
  }, [useFirebase, user]);

  const addPost = useCallback(
    async (content: string, images: string[]) => {
      if (!useFirebase || !user) {
        const newPost: Post = {
          id: `local_${Date.now()}`,
          authorId: "1",
          authorName: "You",
          authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=You",
          content,
          images,
          carTag: undefined,
          likes: 0,
          comments: 0,
          isLiked: false,
          createdAt: new Date(),
        };
        setRawPosts((prev) => [newPost, ...prev]);
        return;
      }

      let displayCar: Post["carTag"] | undefined;
      try {
        const profile = await getUser(user.uid);
        displayCar = profile?.displayCar;
      } catch {
        // Keep flair optional if profile lookup fails.
      }

      await withTimeout(
        createPost({
          authorId: user.uid,
          authorName: user.displayName || "User",
          authorPhoto: user.photoURL || "",
          content,
          images,
          carTag: displayCar,
        }),
        20000,
        "Post submission timed out. Check network and Firestore rules."
      );
    },
    [useFirebase, user]
  );

  const likePost = useCallback(
    async (postId: string): Promise<boolean> => {
      if (!useFirebase || !user) {
        setRawPosts((prev) =>
          prev.map((p) =>
            p.id === postId
              ? { ...p, isLiked: !p.isLiked, likes: p.isLiked ? p.likes - 1 : p.likes + 1 }
              : p
          )
        );
        const post = posts.find((p) => p.id === postId);
        return !post?.isLiked;
      }
      const nowLiked = await toggleLike("posts", postId, user.uid, {
        userName: user.displayName || "User",
        userPhoto: user.photoURL || "",
      });
      setLikedPostIds((prev) => {
        const next = new Set(prev);
        if (nowLiked) next.add(postId);
        else next.delete(postId);
        return next;
      });
      return nowLiked;
    },
    [useFirebase, user, posts]
  );

  const isPostLiked = useCallback(
    async (postId: string): Promise<boolean> => {
      if (!useFirebase || !user) {
        return posts.find((p) => p.id === postId)?.isLiked || false;
      }
      return checkLiked("posts", postId, user.uid);
    },
    [useFirebase, user, posts]
  );

  const bookmarkPost = useCallback(
    async (postId: string): Promise<boolean> => {
      if (!useFirebase || !user) {
        setBookmarkedPostIds((prev) => {
          const next = new Set(prev);
          if (next.has(postId)) next.delete(postId);
          else next.add(postId);
          return next;
        });
        return !bookmarkedPostIds.has(postId);
      }
      return toggleBookmark(user.uid, postId);
    },
    [useFirebase, user, bookmarkedPostIds]
  );

  const isBookmarked = useCallback(
    (postId: string): boolean => {
      return bookmarkedPostIds.has(postId);
    },
    [bookmarkedPostIds]
  );

  const removePost = useCallback(
    async (postId: string) => {
      if (!useFirebase || !user || !db) {
        setRawPosts((prev) => prev.filter((p) => p.id !== postId));
        return;
      }
      await deleteDoc(doc(db, "posts", postId));
    },
    [useFirebase, user]
  );

  return {
    posts,
    loading,
    addPost,
    likePost,
    isPostLiked,
    bookmarkPost,
    isBookmarked,
    likedPostIds,
    bookmarkedPostIds,
    removePost,
  };
}
