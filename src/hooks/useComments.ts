"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { subscribeComments, addComment, createNotification, getUser, subscribeUsers } from "@/lib/firestore";
import { mockComments } from "@/lib/mock-data";
import type { Comment, User as ProfileUser } from "@/types";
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

type UseCommentsOptions = {
  enabled?: boolean;
};

export function useComments(
  postId: string,
  postAuthor?: PostAuthorMeta,
  options: UseCommentsOptions = {}
) {
  const { user, isDemoMode } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileUser>>({});
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && !isDemoMode;
  const enabled = options.enabled ?? true;
  const canWrite = useFirebase && !!user;
  const pendingRef = useRef<Comment[]>([]);
  const { cars } = useCars();

  useEffect(() => {
    if (!useFirebase || !enabled) return;
    const unsub = subscribeUsers((users) => {
      const next: Record<string, ProfileUser> = {};
      for (const profile of users) {
        next[profile.uid] = profile;
      }
      setProfilesById(next);
    });
    return () => unsub();
  }, [useFirebase, enabled]);

  // Enrich comments with live user profiles and resolve flair car IDs.
  const enrichedComments = useMemo(() => {
    return comments.map((comment) => {
      const profile = profilesById[comment.authorId];
      const profileCarTag = profile?.displayCar
        ? {
            make: profile.displayCar.make,
            model: profile.displayCar.model,
            year: profile.displayCar.year,
            ...(profile.displayCar.carId ? { carId: profile.displayCar.carId } : {}),
          }
        : undefined;
      const mapped = {
        ...comment,
        authorName: profile?.displayName || comment.authorName,
        authorPhoto: profile?.photoURL || comment.authorPhoto,
        authorCarTag: profile ? profileCarTag : comment.authorCarTag,
      };
      if (mapped.authorCarTag && !mapped.authorCarTag.carId && cars.length > 0) {
        const match = cars.find(
          (c) =>
            c.year === mapped.authorCarTag!.year &&
            c.make === mapped.authorCarTag!.make &&
            c.model === mapped.authorCarTag!.model
        );
        if (match) {
          return { ...mapped, authorCarTag: { ...mapped.authorCarTag, carId: match.id } };
        }
      }
      return mapped;
    });
  }, [comments, cars, profilesById]);

  useEffect(() => {
    if (!enabled) return;
    if (!useFirebase) {
      const fallback = mockComments[postId] || [];
      queueMicrotask(() => {
        setComments(fallback);
        setLoading(false);
      });
      return;
    }
    queueMicrotask(() => setLoading(true));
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
  }, [enabled, useFirebase, postId]);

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

      if (!canWrite) {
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
    [canWrite, user, postId, comments, postAuthor]
  );

  return { comments: enrichedComments, loading: enabled ? loading : false, postComment };
}
