"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { useEvents } from "@/hooks/useEvents";
import { usePosts } from "@/hooks/usePosts";
import { sortPostsForFeed, type FeedFilter } from "@/lib/feedRanking";
import { PageHeading } from "@/components/layout/PageHeading";
import { CreatePost } from "./CreatePost";
import { FeedDiscovery, MobileUpcomingEvent, upcomingFeedEvents } from "./FeedDiscovery";
import { PostCard } from "./PostCard";

const POSTS_PER_PAGE = 10;

const filters: { key: FeedFilter; label: string }[] = [
  { key: "trending", label: "Trending" },
  { key: "latest", label: "Latest" },
  { key: "hot", label: "Hot" },
];

export function CommunityFeed() {
  const { posts, loading, addPost, removePost, likedPostIds, bookmarkedPostIds } = usePosts();
  const { events, loading: eventsLoading } = useEvents();
  const [filter, setFilter] = useState<FeedFilter>("trending");
  const [visibleCount, setVisibleCount] = useState(POSTS_PER_PAGE);

  const sortedPosts = useMemo(() => sortPostsForFeed(posts, filter), [posts, filter]);
  const upcoming = upcomingFeedEvents(events);
  const visiblePosts = sortedPosts.slice(0, visibleCount);
  const hasMore = visibleCount < sortedPosts.length;

  const handleFilterChange = (nextFilter: FeedFilter) => {
    setFilter(nextFilter);
    setVisibleCount(POSTS_PER_PAGE);
  };

  return (
    <div className="mx-auto max-w-[78rem]">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,30%)] xl:gap-7">
        <section className="min-w-0" aria-labelledby="community-feed-heading">
          <PageHeading id="community-feed-heading" title="Community feed" description="Build updates, roadside finds, and conversations." />

          <CreatePost onPost={addPost} />

          <div className="mb-5 mt-2 flex gap-1 border-b border-border" role="group" aria-label="Feed sorting">
            {filters.map(({ key, label }) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleFilterChange(key)}
                  className={`relative px-4 py-3 text-sm font-semibold transition-colors sm:px-5 ${active ? "text-text-primary" : "text-text-muted hover:text-text-secondary"}`}
                >
                  {label}
                  {active && <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-primary" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          {loading ? (
            <div role="status" className="flex justify-center py-16">
              <Loader2 className="h-5 w-5 animate-spin text-text-muted" aria-label="Loading posts" />
            </div>
          ) : visiblePosts.length === 0 ? (
            <section className="rounded-xl border border-border bg-surface p-7 text-center">
              <h2 className="display-heading text-2xl font-bold text-text-primary">Start the conversation</h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-text-secondary">
                Add a car to your garage, find a meet, or share what you are working on to get your community started.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Link href="/garage" className="action-primary px-4 py-2 text-sm">Open garage</Link>
                <Link href="/events" className="action-secondary px-4 py-2 text-sm">Find an event</Link>
              </div>
            </section>
          ) : (
            <div className="space-y-4">
              {visiblePosts.map((post, index) => (
                <Fragment key={post.id}>
                  <PostCard
                    post={post}
                    onDelete={removePost}
                    initialLiked={likedPostIds.has(post.id)}
                    initialSaved={bookmarkedPostIds.has(post.id)}
                    skipStatusFetch
                  />
                  {index === 0 && upcoming[0] && <MobileUpcomingEvent event={upcoming[0]} />}
                </Fragment>
              ))}
            </div>
          )}

          {!loading && hasMore && (
            <div className="mt-8 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((count) => count + POSTS_PER_PAGE)}
                className="action-secondary px-6 py-2.5 text-sm"
              >
                Load more
              </button>
            </div>
          )}
        </section>

        <FeedDiscovery upcoming={upcoming} loading={eventsLoading} />
      </div>
    </div>
  );
}
