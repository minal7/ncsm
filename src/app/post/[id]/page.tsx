"use client";

import { useParams, useRouter } from "next/navigation";
import { usePosts } from "@/hooks/usePosts";
import { PostCard } from "@/components/feed/PostCard";
import { ArrowLeft, FileText, Loader2 } from "lucide-react";

export default function PostDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { posts, loading, removePost, likedPostIds, bookmarkedPostIds } = usePosts();
  const post = posts.find((p) => p.id === params.id);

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
        initialLiked={likedPostIds.has(post.id)}
        initialSaved={bookmarkedPostIds.has(post.id)}
        skipStatusFetch
      />
    </div>
  );
}
