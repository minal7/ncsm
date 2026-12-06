"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { subscribeComments, addComment, createNotification, getUser, subscribeUsers } from "@/lib/firestore";
import { mockComments } from "@/lib/mock-data";
import { addDemoComment, readDemoComments } from "@/lib/demo-state";
import type { Comment, User as ProfileUser } from "@/types";
import { useCars } from "@/hooks/useCars";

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
  const useFirebase = isConfigured && !isDemoMode && !!user;
  const enabled = options.enabled ?? true;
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
    if (useFirebase) return;
    const timer = setTimeout(() => {
      setComments(isDemoMode ? [...(mockComments[postId] ?? []), ...readDemoComments("posts", postId)] : []);
      setLoading(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [isDemoMode, postId, useFirebase]);

  useEffect(() => {
    if (!enabled || !useFirebase) return;
    const unsub = subscribeComments(postId, (newComments) => {
      setComments(newComments);
      setLoading(false);
    });
    return () => unsub();
  }, [enabled, useFirebase, postId]);

  const postComment = useCallback(
    async (content: string, replyTo?: string, replyToName?: string) => {
      const authorId = user?.uid || "1";
      const authorName = user?.displayName || "You";
      const authorPhoto = user?.photoURL || "https://api.dicebear.com/9.x/avataaars/svg?seed=You";

      if (!useFirebase) {
        if (!isDemoMode) throw new Error("Sign in to comment.");
        const newComment = addDemoComment("posts", {
          postId,
          authorId,
          authorName,
          authorPhoto,
          content,
          replyTo,
          replyToName,
        });
        setComments((prev) => [...prev, newComment]);
        return;
      }

      let authorCarTag: { make: string; model: string; year: number; carId?: string } | undefined;
      try {
        const profile = await getUser(authorId);
        authorCarTag = profile?.displayCar;
      } catch {
        // keep authorCarTag undefined
      }
      await addComment(postId, {
        authorId,
        authorName,
        authorPhoto,
        content,
        replyTo,
        replyToName,
        authorCarTag,
      });

      const actorId = authorId;
      const actorName = authorName;
      const actorPhoto = authorPhoto;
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
    [useFirebase, isDemoMode, user, postId, comments, postAuthor]
  );

  return { comments: enrichedComments, loading: enabled ? loading : false, postComment };
}
