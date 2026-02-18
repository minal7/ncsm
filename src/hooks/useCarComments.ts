"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { subscribeCarComments, addCarComment } from "@/lib/firestore";
import type { Comment } from "@/types";

export function useCarComments(carId: string) {
  const { user, isDemoMode } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && !isDemoMode && !!user;

  useEffect(() => {
    if (!useFirebase) {
      setComments([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = subscribeCarComments(carId, (newComments) => {
      setComments(newComments);
      setLoading(false);
    });
    return () => unsub();
  }, [useFirebase, carId]);

  const postComment = useCallback(
    async (content: string, replyTo?: string, replyToName?: string) => {
      if (!useFirebase || !user) {
        const newComment: Comment = {
          id: `local_${Date.now()}`,
          postId: carId,
          authorId: user?.uid || "1",
          authorName: user?.displayName || "You",
          authorPhoto: user?.photoURL || "https://api.dicebear.com/9.x/avataaars/svg?seed=You",
          content,
          likes: 0,
          replyTo,
          replyToName,
          createdAt: new Date(),
        };
        setComments((prev) => [...prev, newComment]);
        return;
      }
      await addCarComment(carId, {
        authorId: user.uid,
        authorName: user.displayName || "User",
        authorPhoto: user.photoURL || "",
        content,
        replyTo,
        replyToName,
      });
    },
    [useFirebase, user, carId]
  );

  return { comments, loading, postComment };
}
