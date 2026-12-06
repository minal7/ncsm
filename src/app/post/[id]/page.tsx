"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import {
  getPost as fetchPost,
  deletePost as deletePostRemote,
  checkLiked,
  checkBookmarked,
} from "@/lib/firestore";
import { mockPosts } from "@/lib/mock-data";
import { readDemoPosts } from "@/lib/demo-state";
import { PostCard } from "@/components/feed/PostCard";
import { ArrowLeft, FileText, Loader2 } from "lucide-react";
import type { Post } from "@/types";

export default function PostDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, isDemoMode, isFirebaseConfigured } = useAuth();
  const [post, setPost] = useState<Post | null>(null);
  const [loading, setLoading] = useState(true);
  const [initialLiked, setInitialLiked] = useState(false);
  const [initialSaved, setInitialSaved] = useState(false);
  const postId = typeof params.id === "string" ? params.id : "";
  const useFirebase = isConfigured && isFirebaseConfigured && !isDemoMode && !!user;

  useEffect(() => {
    if (!postId) {
      setLoading(false);
      return;
    }

    if (isDemoMode || !isFirebaseConfigured) {
      const found = readDemoPosts().find((p) => p.id === postId) || mockPosts.find((p) => p.id === postId) || null;
      setPost(found);
      setLoading(false);
      return;
    }

    if (!user) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const [fetched, liked, saved] = await Promise.all([
          fetchPost(postId),
          checkLiked("posts", postId, user.uid).catch(() => false),
          checkBookmarked(user.uid, postId).catch(() => false),
        ]);
        if (!cancelled) {
          setPost(fetched);
          setInitialLiked(liked);
          setInitialSaved(saved);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [postId, user, isDemoMode, isFirebaseConfigured]);

  const removePost = useCallback(
    async (id: string) => {
      if (useFirebase) {
        await deletePostRemote(id);
      }
      router.push("/");
    },
    [useFirebase, router]
  );

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="w-6 h-6 text-primary animate-spin" /></div>;
  }

  if (!post) {
    return (
      <div className="text-center py-20">
        <FileText className="w-16 h-16 text-text-muted mx-auto mb-4 opacity-30" />
        <h2 className="text-[20px] font-bold text-text-primary mb-2">Post Not Found</h2>
        <p className="text-text-muted mb-4">This post doesn&apos;t exist or has been removed.</p>
        <button onClick={() => router.push("/")} className="px-4 py-2 bg-primary text-white rounded-full text-[13px] font-medium hover:bg-primary-hover transition-colors">
          Back to Feed
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      <button onClick={() => router.back()} className="flex items-center gap-2 text-[13px] text-text-muted hover:text-text-primary mb-4 transition-colors">
        <ArrowLeft className="w-4 h-4" /> Back
      </button>
      <PostCard
        post={post}
        onDelete={removePost}
        initialLiked={initialLiked}
        initialSaved={initialSaved}
        skipStatusFetch
      />
    </div>
  );
}
