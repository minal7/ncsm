"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { subscribeComments, addComment, getUser } from "@/lib/firestore";
import { mockComments } from "@/lib/mock-data";
import type { Comment } from "@/types";

function matchPending(server: Comment, pending: Comment): boolean {
  return (
    server.authorId === pending.authorId &&
    server.content === pending.content &&
    (server.replyTo || "") === (pending.replyTo || "")
  );
}

export function useComments(postId: string) {
  const { user, isDemoMode } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && !isDemoMode && !!user;
  const pendingRef = useRef<Comment[]>([]);

  useEffect(() => {
    if (!useFirebase) {
      setComments(mockComments[postId] || []);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = subscribeComments(postId, (newComments) => {
      const stillPending = pendingRef.current.filter(
        (p) => !newComments.some((s) => matchPending(s, p))
      );
      pendingRef.current = stillPending;
      setComments([...newComments, ...stillPending].sort((a, b) => {
        const ta = a.createdAt instanceof Date ? a.createdAt.getTime() : (a.createdAt as { seconds?: number })?.seconds ? (a.createdAt as { seconds: number }).seconds * 1000 : 0;
        const tb = b.createdAt instanceof Date ? b.createdAt.getTime() : (b.createdAt as { seconds?: number })?.seconds ? (b.createdAt as { seconds: number }).seconds * 1000 : 0;
        return ta - tb;
      }));
      setLoading(false);
    });
    return () => unsub();
  }, [useFirebase, postId]);

  const postComment = useCallback(
    async (content: string, replyTo?: string, replyToName?: string) => {
      if (!user) return;

      const optimistic: Comment = {
        id: `pending_${Date.now()}`,
        postId,
        authorId: user.uid,
        authorName: user.displayName || "User",
        authorPhoto: user.photoURL || "",
        content,
        likes: 0,
        replyTo,
        replyToName,
        createdAt: new Date(),
      };

      if (!useFirebase) {
        optimistic.authorCarTag = undefined;
        setComments((prev) => [...prev, optimistic]);
        return;
      }

      let authorCarTag: { make: string; model: string; year: number } | undefined;
      try {
        const profile = await getUser(user.uid);
        authorCarTag = profile?.displayCar;
      } catch {
        // keep authorCarTag undefined
      }
      optimistic.authorCarTag = authorCarTag;
      pendingRef.current = [...pendingRef.current, optimistic];
      setComments((prev) => [...prev, optimistic].sort((a, b) => {
        const ta = a.createdAt instanceof Date ? a.createdAt.getTime() : 0;
        const tb = b.createdAt instanceof Date ? b.createdAt.getTime() : 0;
        return ta - tb;
      }));

      await addComment(postId, {
        authorId: user.uid,
        authorName: user.displayName || "User",
        authorPhoto: user.photoURL || "",
        content,
        replyTo,
        replyToName,
        authorCarTag,
      });
    },
    [useFirebase, user, postId]
  );

  return { comments, loading, postComment };
}
