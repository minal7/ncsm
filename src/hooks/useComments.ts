"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { subscribeComments, addComment } from "@/lib/firestore";
import { mockComments } from "@/lib/mock-data";
import type { Comment } from "@/types";

export function useComments(postId: string) {
  const { user, isDemoMode } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && !isDemoMode && !!user;

  useEffect(() => {
    if (!useFirebase) {
      setComments(mockComments[postId] || []);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = subscribeComments(postId, (newComments) => {
      setComments(newComments);
      setLoading(false);
    });
    return () => unsub();
  }, [useFirebase, postId]);

  const postComment = useCallback(
    async (content: string, replyTo?: string, replyToName?: string) => {
      if (!useFirebase || !user) {
        const newComment: Comment = {
          id: `local_${Date.now()}`,
          postId,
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
      await addComment(postId, {
        authorId: user.uid,
        authorName: user.displayName || "User",
        authorPhoto: user.photoURL || "",
        content,
        replyTo,
        replyToName,
      });
    },
    [useFirebase, user, postId]
  );

  return { comments, loading, postComment };
}
