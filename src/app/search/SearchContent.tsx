"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { subscribeFollowCounts, subscribeUsers } from "@/lib/firestore";
import { mockUsers } from "@/lib/mock-data";
import { useCars } from "@/hooks/useCars";
import { usePosts } from "@/hooks/usePosts";
import { useEvents } from "@/hooks/useEvents";
import { PostCard } from "@/components/feed/PostCard";
import { CarCard } from "@/components/garage/CarCard";
import { EventCard } from "@/components/events/EventCard";
import { Search, Users, Car, CalendarDays, FileText, Loader2 } from "lucide-react";
import type { User } from "@/types";

type SearchTab = "all" | "cars" | "people" | "posts" | "events";

export function SearchContent({ initialQuery = "" }: { initialQuery?: string }) {
  const { user, isDemoMode } = useAuth();
  const useFirebase = isConfigured && !isDemoMode && !!user;
  const [query, setQuery] = useState(initialQuery);
  const [activeTab, setActiveTab] = useState<SearchTab>("all");
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [followCountsByUser, setFollowCountsByUser] = useState<Record<string, { followers: number; following: number }>>({});
  const [usersLoading, setUsersLoading] = useState(useFirebase);
  const [followCountsLoading, setFollowCountsLoading] = useState(useFirebase);
  const { cars: allCars, loading: carsLoading } = useCars();
  const { posts: allPosts, loading: postsLoading, likedPostIds, bookmarkedPostIds } = usePosts();
  const { events: allEvents, loading: eventsLoading } = useEvents();

  useEffect(() => {
    if (!useFirebase) {
      queueMicrotask(() => {
        setAllUsers([]);
        setFollowCountsByUser({});
        setUsersLoading(false);
        setFollowCountsLoading(false);
      });
      return;
    }

    const loadingTimeoutId = setTimeout(() => {
      setUsersLoading(true);
      setFollowCountsLoading(true);
    }, 0);

    const unsubUsers = subscribeUsers((users) => {
      setAllUsers(users);
      setUsersLoading(false);
    });
    const unsubFollowCounts = subscribeFollowCounts((counts) => {
      setFollowCountsByUser(counts);
      setFollowCountsLoading(false);
    });
    return () => {
      clearTimeout(loadingTimeoutId);
      unsubUsers();
      unsubFollowCounts();
    };
  }, [useFirebase]);

  const searchableUsers = useFirebase ? allUsers : mockUsers;
  const carCountsByUser = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const car of allCars) {
      counts[car.ownerId] = (counts[car.ownerId] || 0) + 1;
    }
    return counts;
  }, [allCars]);

  const results = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return { users: [], cars: [], posts: [], events: [] };

    const users = searchableUsers.filter(
      (u) => u.displayName.toLowerCase().includes(q) || u.bio?.toLowerCase().includes(q) || u.location?.toLowerCase().includes(q)
    );
    const cars = allCars.filter(
      (c) => c.make.toLowerCase().includes(q) || c.model.toLowerCase().includes(q) || c.ownerName.toLowerCase().includes(q) || c.description.toLowerCase().includes(q) || c.color.toLowerCase().includes(q)
    );
    const posts = allPosts.filter(
      (p) => p.content.toLowerCase().includes(q) || p.authorName.toLowerCase().includes(q) || p.carTag?.make.toLowerCase().includes(q) || p.carTag?.model.toLowerCase().includes(q)
    );
    const events = allEvents.filter(
      (e) => e.title.toLowerCase().includes(q) || e.description.toLowerCase().includes(q) || e.location.toLowerCase().includes(q) || e.tags.some((t) => t.toLowerCase().includes(q))
    );

    return { users, cars, posts, events };
  }, [query, searchableUsers, allCars, allPosts, allEvents]);

  const totalResults = results.users.length + results.cars.length + results.posts.length + results.events.length;
  const loadingResults =
    carsLoading ||
    postsLoading ||
    eventsLoading ||
    (useFirebase && (usersLoading || followCountsLoading));

  const tabs: { value: SearchTab; label: string; icon: typeof Search; count: number }[] = [
    { value: "all", label: "All", icon: Search, count: totalResults },
    { value: "cars", label: "Cars", icon: Car, count: results.cars.length },
    { value: "people", label: "People", icon: Users, count: results.users.length },
    { value: "posts", label: "Posts", icon: FileText, count: results.posts.length },
    { value: "events", label: "Events", icon: CalendarDays, count: results.events.length },
  ];

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-6">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search cars, people, events, posts..."
            className="w-full pl-12 pr-4 py-3.5 bg-surface border-none shadow-subtle rounded-2xl text-[14px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all"
            autoFocus
          />
        </div>
      </div>

      {query.trim() && (
        loadingResults ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-6 h-6 text-primary animate-spin" />
          </div>
        ) : (
        <>
          <div className="flex gap-1 mb-6 overflow-x-auto pb-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button key={tab.value} onClick={() => setActiveTab(tab.value)} className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-[11px] font-medium whitespace-nowrap transition-all ${activeTab === tab.value ? "bg-primary text-white" : "bg-surface shadow-subtle text-text-secondary hover:bg-surface-hover"}`}>
                  <Icon className="w-3.5 h-3.5" /> {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>

          <p className="text-[13px] text-text-muted mb-4">{totalResults} result{totalResults !== 1 ? "s" : ""} for &quot;{query}&quot;</p>

          {(activeTab === "all" || activeTab === "people") && results.users.length > 0 && (
            <div className="mb-8">
              {activeTab === "all" && <h2 className="text-[13px] font-semibold text-text-primary mb-3 uppercase tracking-wider">People</h2>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {results.users.map((u) => {
                  const carsCount = useFirebase ? (carCountsByUser[u.uid] || 0) : u.carsCount;
                  const followersCount = useFirebase ? (followCountsByUser[u.uid]?.followers || 0) : u.followersCount;
                  return (
                    <Link key={u.uid} href={`/user/${u.uid}`} className="flex items-center gap-3 p-4 bg-surface shadow-subtle rounded-xl hover:bg-surface-hover transition-colors">
                      <img src={u.photoURL || "https://api.dicebear.com/9.x/avataaars/svg?seed=User"} alt={u.displayName} className="w-12 h-12 rounded-full object-cover" />
                      <div className="min-w-0">
                        <div className="font-semibold text-[13px] text-text-primary truncate">{u.displayName}</div>
                        {u.bio && <div className="text-[11px] text-text-muted truncate">{u.bio}</div>}
                        <div className="text-[11px] text-text-muted mt-0.5">{carsCount} cars &middot; {followersCount.toLocaleString()} followers</div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {(activeTab === "all" || activeTab === "cars") && results.cars.length > 0 && (
            <div className="mb-8">
              {activeTab === "all" && <h2 className="text-[13px] font-semibold text-text-primary mb-3 uppercase tracking-wider">Cars</h2>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {results.cars.map((car) => <CarCard key={car.id} car={car} />)}
              </div>
            </div>
          )}

          {(activeTab === "all" || activeTab === "posts") && results.posts.length > 0 && (
            <div className="mb-8">
              {activeTab === "all" && <h2 className="text-[13px] font-semibold text-text-primary mb-3 uppercase tracking-wider">Posts</h2>}
              <div className="max-w-2xl space-y-4">
                {results.posts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    initialLiked={likedPostIds.has(post.id)}
                    initialSaved={bookmarkedPostIds.has(post.id)}
                    skipStatusFetch
                  />
                ))}
              </div>
            </div>
          )}

          {(activeTab === "all" || activeTab === "events") && results.events.length > 0 && (
            <div className="mb-8">
              {activeTab === "all" && <h2 className="text-[13px] font-semibold text-text-primary mb-3 uppercase tracking-wider">Events</h2>}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {results.events.map((event) => <EventCard key={event.id} event={event} />)}
              </div>
            </div>
          )}

          {totalResults === 0 && (
            <div className="text-center py-16">
              <Search className="w-16 h-16 text-text-muted mx-auto mb-4 opacity-30" />
              <h3 className="text-[17px] font-semibold text-text-primary mb-1">No results found</h3>
              <p className="text-[13px] text-text-muted">Try different keywords or filters</p>
            </div>
          )}
        </>
        )
      )}

      {!query.trim() && (
        <div className="text-center py-16">
          <Search className="w-16 h-16 text-text-muted mx-auto mb-4 opacity-30" />
          <h3 className="text-[17px] font-semibold text-text-primary mb-1">Search NCSM</h3>
          <p className="text-[13px] text-text-muted">Find cars, people, events, and posts</p>
        </div>
      )}
    </div>
  );
}
