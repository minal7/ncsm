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
      <div className="mb-8">
        <h1 className="text-[28px] font-bold tracking-tight text-text-primary">Feed</h1>
        <p className="text-[14px] text-text-muted mt-1">See what the community is sharing</p>
      </div>

      <CreatePost onPost={addPost} />

      <div className="flex items-center gap-1 mb-8 bg-surface rounded-xl p-1 shadow-subtle">
        {([
          { key: "trending" as const, label: "Trending", icon: TrendingUp },
          { key: "latest" as const, label: "Latest", icon: Clock },
          { key: "hot" as const, label: "Hot", icon: Flame },
        ]).map(({ key, label, icon: Icon }) => (
          <button key={key} onClick={() => handleFilterChange(key)}
            className={`flex items-center gap-1.5 flex-1 justify-center py-2 px-3 rounded-lg text-[13px] font-medium transition-all duration-300 ${filter === key ? "bg-text-primary text-surface shadow-sm" : "text-text-muted hover:text-text-secondary"}`}>
            <Icon className="w-3.5 h-3.5" />{label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-5 h-5 text-text-muted animate-spin" />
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
        <div className="text-center mt-10">
          <button
            onClick={() => setVisibleCount((c) => c + POSTS_PER_PAGE)}
            className="px-6 py-2.5 bg-surface rounded-full text-[13px] font-medium text-text-secondary shadow-subtle hover:shadow-elevated transition-all duration-300"
          >
            Load More
          </button>
        </div>
      )}
    </div>
  );
}
