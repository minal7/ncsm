"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { subscribeComments, addComment, createNotification, getUser } from "@/lib/firestore";
import { mockComments } from "@/lib/mock-data";
import type { Comment } from "@/types";
import { useCars } from "@/hooks/useCars";

function matchPending(server: Comment, pending: Comment): boolean {
  return (
    server.authorId === pending.authorId &&
    server.content === pending.content &&
    (server.replyTo || "") === (pending.replyTo || "")
  );
}

type PostAuthorMeta = {
  id: string;
  name: string;
  photo: string;
};

export function useComments(postId: string, postAuthor?: PostAuthorMeta) {
  const { user, isDemoMode } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && !isDemoMode && !!user;
  const pendingRef = useRef<Comment[]>([]);
  const { cars } = useCars();

  // Enrich comments: fill in authorCarTag.carId from loaded cars when missing
  const enrichedComments = useMemo(() => {
    if (cars.length === 0) return comments;
    return comments.map((comment) => {
      if (comment.authorCarTag && !comment.authorCarTag.carId) {
        const match = cars.find(
          (c) =>
            c.year === comment.authorCarTag!.year &&
            c.make === comment.authorCarTag!.make &&
            c.model === comment.authorCarTag!.model
        );
        if (match) {
          return { ...comment, authorCarTag: { ...comment.authorCarTag, carId: match.id } };
        }
      }
      return comment;
    });
  }, [comments, cars]);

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

      let authorCarTag: { make: string; model: string; year: number; carId?: string } | undefined;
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

      const actorId = user.uid;
      const actorName = user.displayName || "User";
      const actorPhoto = user.photoURL || "";
      const parentComment = replyTo
        ? comments.find((comment) => comment.id === replyTo)
        : undefined;

      if (replyTo && parentComment && parentComment.authorId !== actorId) {
        createNotification({
          userId: parentComment.authorId,
          type: "comment",
          actorId,
          actorName,
          actorPhoto,
          message: "replied to your comment",
          targetUrl: `/post/${postId}/thread/${parentComment.id}`,
        }).catch(() => {});
      }

      if (postAuthor && postAuthor.id !== actorId && (!parentComment || postAuthor.id !== parentComment.authorId)) {
        createNotification({
          userId: postAuthor.id,
          type: "comment",
          actorId,
          actorName,
          actorPhoto,
          message: replyTo ? "replied in your post" : "commented on your post",
          targetUrl: `/post/${postId}`,
        }).catch(() => {});
      }
    },
    [useFirebase, user, postId, comments, postAuthor]
  );

  return { comments: enrichedComments, loading, postComment };
}
