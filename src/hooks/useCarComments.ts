"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import {
  subscribeCarComments,
  addCarComment,
  createNotification,
  getUser,
} from "@/lib/firestore";
import type { Comment } from "@/types";
import { useCars } from "@/hooks/useCars";

type CarOwnerMeta = {
  id: string;
  name: string;
  photo: string;
};

export function useCarComments(carId: string, carOwner?: CarOwnerMeta) {
  const { user, isDemoMode } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && !isDemoMode && !!user;
  const { cars } = useCars();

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
    if (!useFirebase) return;
    queueMicrotask(() => setLoading(true));
    const unsub = subscribeCarComments(carId, (newComments) => {
      setComments(newComments);
      setLoading(false);
    });
    return () => unsub();
  }, [useFirebase, carId]);

  const postComment = useCallback(
    async (content: string, replyTo?: string, replyToName?: string) => {
      let authorCarTag: { make: string; model: string; year: number; carId?: string } | undefined;
      if (user && useFirebase) {
        try {
          const profile = await getUser(user.uid);
          authorCarTag = profile?.displayCar;
        } catch {
          // Keep flair optional if profile lookup fails.
        }
      }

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
          authorCarTag,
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
          message: "replied to your car comment",
          targetUrl: `/garage/${carId}/thread/${parentComment.id}`,
        }).catch(() => {});
      }

      if (carOwner && carOwner.id !== actorId && (!parentComment || carOwner.id !== parentComment.authorId)) {
        createNotification({
          userId: carOwner.id,
          type: "comment",
          actorId,
          actorName,
          actorPhoto,
          message: replyTo ? "replied in comments on your car" : "commented on your car",
          targetUrl: `/garage/${carId}`,
        }).catch(() => {});
      }
    },
    [useFirebase, user, carId, comments, carOwner]
  );

  return { comments: enrichedComments, loading: useFirebase ? loading : false, postComment };
}
