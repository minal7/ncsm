"use client";

import { useState } from "react";
import { PostCard } from "@/components/feed/PostCard";
import { CreatePost } from "@/components/feed/CreatePost";
import { usePosts } from "@/hooks/usePosts";
import { Flame, Clock, TrendingUp, Loader2 } from "lucide-react";

type FeedFilter = "trending" | "latest" | "hot";

const POSTS_PER_PAGE = 10;

export default function FeedPage() {
  const [filter, setFilter] = useState<FeedFilter>("trending");
  const [visibleCount, setVisibleCount] = useState(POSTS_PER_PAGE);
  const { posts, loading, addPost, removePost } = usePosts();

  const postTime = (p: { createdAt: unknown }) => {
    const t = p.createdAt;
    if (t instanceof Date) return t.getTime();
    if (t && typeof t === "object" && "seconds" in t && typeof (t as { seconds: number }).seconds === "number") {
      return (t as { seconds: number }).seconds * 1000;
    }
    return 0;
  };

  const sortedPosts = [...posts].sort((a, b) => {
    if (filter === "latest") return postTime(b) - postTime(a);
    if (filter === "hot") return b.comments - a.comments;
    return b.likes - a.likes;
  });

  const visiblePosts = sortedPosts.slice(0, visibleCount);
  const hasMore = visibleCount < sortedPosts.length;

  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-text-primary">Feed</h1>
        <p className="text-sm text-text-muted mt-1">See what the community is sharing</p>
      </div>

      <CreatePost onPost={addPost} />

      <div className="flex items-center gap-1 mb-6 bg-surface border border-border rounded-xl p-1">
        {([
          { key: "trending" as const, label: "Trending", icon: TrendingUp },
          { key: "latest" as const, label: "Latest", icon: Clock },
          { key: "hot" as const, label: "Hot", icon: Flame },
        ]).map(({ key, label, icon: Icon }) => (
          <button key={key} onClick={() => setFilter(key)}
            className={`flex items-center gap-1.5 flex-1 justify-center py-2 px-3 rounded-lg text-sm font-medium transition-all ${filter === key ? "bg-primary text-white shadow-sm" : "text-text-muted hover:text-text-secondary"}`}>
            <Icon className="w-4 h-4" />{label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 text-primary animate-spin" />
        </div>
      ) : (
        <div className="space-y-4">
          {visiblePosts.map((post) => (
            <PostCard key={post.id} post={post} onDelete={removePost} />
          ))}
        </div>
      )}

      {!loading && hasMore && (
        <div className="text-center mt-8">
          <button
            onClick={() => setVisibleCount((c) => c + POSTS_PER_PAGE)}
            className="px-6 py-2.5 bg-surface border border-border rounded-xl text-sm font-medium text-text-secondary hover:bg-surface-hover transition-colors"
          >
            Load More Posts
          </button>
        </div>
      )}
    </div>
  );
}
