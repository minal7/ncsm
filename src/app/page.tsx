"use client";

import { useMemo, useState } from "react";
import { PostCard } from "@/components/feed/PostCard";
import { CreatePost } from "@/components/feed/CreatePost";
import { usePosts } from "@/hooks/usePosts";
import { sortPostsForFeed, type FeedFilter } from "@/lib/feedRanking";
import { Flame, Clock, TrendingUp, Loader2 } from "lucide-react";

const POSTS_PER_PAGE = 10;

export default function FeedPage() {
  const [filter, setFilter] = useState<FeedFilter>("trending");
  const [visibleCount, setVisibleCount] = useState(POSTS_PER_PAGE);

  const handleFilterChange = (newFilter: FeedFilter) => {
    setFilter(newFilter);
    setVisibleCount(POSTS_PER_PAGE);
  };
  const { posts, loading, addPost, removePost, likedPostIds, bookmarkedPostIds } = usePosts();

  const sortedPosts = useMemo(
    () => sortPostsForFeed(posts, filter),
    [posts, filter]
  );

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
          <button key={key} onClick={() => handleFilterChange(key)}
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
          {visiblePosts.length === 0 ? (
            <div className="text-center py-16">
              <Clock className="w-16 h-16 text-text-muted mx-auto mb-4 opacity-30" />
              <h3 className="text-lg font-semibold text-text-primary mb-1">No posts yet</h3>
              <p className="text-sm text-text-muted">Be the first to share something with the community!</p>
            </div>
          ) : (
            visiblePosts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                onDelete={removePost}
                initialLiked={likedPostIds.has(post.id)}
                initialSaved={bookmarkedPostIds.has(post.id)}
                skipStatusFetch
              />
            ))
          )}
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
