"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import {
  subscribeCarComments,
  addCarComment,
  createNotification,
  getUser,
  subscribeUsers,
} from "@/lib/firestore";
import type { Comment, User as ProfileUser } from "@/types";
import { useCars } from "@/hooks/useCars";

type CarOwnerMeta = {
  id: string;
  name: string;
  photo: string;
};

export function useCarComments(carId: string, carOwner?: CarOwnerMeta) {
  const { user, isDemoMode } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileUser>>({});
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && !isDemoMode;
  const canWrite = useFirebase && !!user;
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

      if (!canWrite || !user) {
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
    [canWrite, useFirebase, user, carId, comments, carOwner]
  );

  return { comments: enrichedComments, loading: useFirebase ? loading : false, postComment };
}
