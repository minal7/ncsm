"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { EventCard } from "@/components/events/EventCard";
import { useEvents } from "@/hooks/useEvents";
import { AdminEventsLink } from "@/components/events/AdminEventsLink";
import { eventDate, eventEnded } from "@/lib/event-directory";
import { mockEvents } from "@/lib/mock-data";
import { DiscoveryPreview } from "@/components/home/DiscoveryPreview";
import { PageHeading } from "@/components/layout/PageHeading";
import { useAuth } from "@/contexts/AuthContext";
import { EventCategory } from "@/types";
import {
  CalendarDays,
  MapPin,
  Search,
  Filter,
  ChevronRight,
  Loader2,
} from "lucide-react";
import { isBefore, addMonths } from "date-fns";

const categories: { value: EventCategory | "all"; label: string }[] = [
  { value: "all", label: "All Events" },
  { value: "cars-and-coffee", label: "Cars & Coffee" },
  { value: "car-show", label: "Car Shows" },
  { value: "track-day", label: "Track Days" },
  { value: "cruise", label: "Cruises" },
  { value: "drift", label: "Drift" },
  { value: "swap-meet", label: "Swap Meets" },
  { value: "drag-race", label: "Drag Racing" },
  { value: "rally", label: "Rally" },
  { value: "meetup", label: "Meetups" },
];

type TimeFilter = "upcoming" | "this-week" | "this-month" | "all";

export default function EventsPage() {
  const { events: allEvents, loading, error } = useEvents();
  const { user, isDemoMode, isFirebaseConfigured } = useAuth();
  const [visibleCount, setVisibleCount] = useState(24);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<EventCategory | "all">("all");
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("upcoming");
  const [showFilters, setShowFilters] = useState(false);

  const filteredEvents = useMemo(() => {
    let events = allEvents.filter(e => e.listingStatus !== "withdrawn" && (timeFilter === "all" || e.listingStatus !== "cancelled"));
    const now = new Date();

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      events = events.filter(
        (event) =>
          event.title.toLowerCase().includes(q) ||
          event.description.toLowerCase().includes(q) ||
          event.location.toLowerCase().includes(q) ||
          event.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    }

    if (selectedCategory !== "all") {
      events = events.filter((event) => event.category === selectedCategory);
    }

    switch (timeFilter) {
      case "upcoming":
        events = events.filter((e) => !eventEnded(e, now));
        break;
      case "this-week":
        const nextWeek = new Date(now);
        nextWeek.setDate(nextWeek.getDate() + 7);
        events = events.filter(
          (e) => !eventEnded(e, now) && isBefore(e.date, nextWeek)
        );
        break;
      case "this-month":
        events = events.filter(
          (e) => !eventEnded(e, now) && isBefore(e.date, addMonths(now, 1))
        );
        break;
    }

    events.sort((a, b) => a.date.getTime() - b.date.getTime());

    return events;
  }, [allEvents, searchQuery, selectedCategory, timeFilter]);

  const now = new Date();
  const attendingEvents = allEvents.filter(
    (e) => e.isAttending && !eventEnded(e, now)
  );
  const showGuestPreview =
    !loading &&
    !error &&
    !user &&
    !isDemoMode &&
    (filteredEvents.length === 0 || !isFirebaseConfigured) &&
    !searchQuery &&
    selectedCategory === "all" &&
    timeFilter === "upcoming";

  const heading = (
    <PageHeading
      title="Car events"
      description="Find a meet, show, or track day worth the drive."
      actions={<><Link href="/events/submit" className="action-secondary px-4 text-sm">Share a meet</Link><AdminEventsLink /></>}
    />
  );

  if (showGuestPreview) {
    return (
      <>
        {heading}
        <DiscoveryPreview
          title="Sample events"
          description="There are no published upcoming events to show here yet. Explore the demo calendar or share a meet you know about."
          fallbackImage="/redesign/events.webp"
          items={mockEvents.slice(0, 3).map((event) => ({
            id: event.id,
            title: event.title,
            meta: `${eventDate(event, { month: "short", day: "numeric" })} · ${event.location}`,
            image: event.image,
          }))}
        />
      </>
    );
  }

  return (
    <div className="@container">
      {heading}
      {!loading && attendingEvents.length > 0 && (
        <div className="mb-8 bg-surface rounded-2xl p-5 shadow-subtle">
          <h2 className="text-[13px] font-semibold text-text-primary mb-3 flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-primary" />
            Your Upcoming Events
          </h2>
          <div className="space-y-2">
            {attendingEvents.slice(0, 3).map((event) => (
              <Link
                href={`/events/${event.id}`}
                key={event.id}
                className="flex items-center gap-3 bg-surface-hover rounded-xl p-3 hover:bg-border/50 transition-colors"
              >
                <div className="text-center bg-surface rounded-xl px-2.5 py-1.5 min-w-[48px] shadow-subtle">
                  <div className="text-[10px] font-bold text-primary uppercase tracking-wide">
                    {eventDate(event, { month: "short" })}
                  </div>
                  <div className="text-[14px] font-bold text-text-primary">
                    {eventDate(event, { day: "2-digit" })}
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-medium text-text-primary truncate">
                    {event.title}
                  </p>
                  <div className="flex items-center gap-1 text-[11px] text-text-muted">
                    <MapPin className="w-3 h-3" />
                    {event.location}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-text-muted shrink-0" />
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-4 mb-8">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
            <input
              type="text"
              placeholder="Search events, locations, tags..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 bg-surface border-none rounded-xl text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30 shadow-subtle transition-all"
            />
          </div>
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`p-2.5 rounded-xl transition-all ${
              showFilters
                ? "bg-primary/10 text-primary"
                : "bg-surface text-text-muted hover:bg-surface-hover shadow-subtle"
            }`}
          >
            <Filter className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {(
            [
              { value: "upcoming", label: "Upcoming" },
              { value: "this-week", label: "This Week" },
              { value: "this-month", label: "This Month" },
              { value: "all", label: "All Time" },
            ] as const
          ).map((option) => (
            <button
              key={option.value}
              onClick={() => setTimeFilter(option.value)}
              className={`px-4 py-1.5 rounded-full text-[12px] font-medium whitespace-nowrap transition-all ${
                timeFilter === option.value
                  ? "bg-text-primary text-surface"
                  : "bg-surface text-text-secondary hover:bg-surface-hover shadow-subtle"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        {showFilters && (
          <div className="bg-surface rounded-2xl p-5 shadow-subtle animate-fade-in">
            <label className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-3 block">
              Category
            </label>
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => (
                <button
                  key={cat.value}
                  onClick={() => setSelectedCategory(cat.value)}
                  className={`px-3 py-1.5 rounded-full text-[12px] font-medium transition-all ${
                    selectedCategory === cat.value
                      ? "bg-text-primary text-surface"
                      : "bg-surface-hover text-text-secondary hover:bg-border"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="mb-5 text-[13px] text-text-muted">
        {loading ? "Loading events..." : `${filteredEvents.length} events found`}
      </div>

      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-5 h-5 text-text-muted animate-spin" />
        </div>
      ) : filteredEvents.length > 0 ? (
        <div className="grid grid-cols-1 gap-5 @2xl:grid-cols-2">
          {filteredEvents.slice(0, visibleCount).map((event) => (
            <EventCard key={event.id} event={event} />
          ))}
          {filteredEvents.length > visibleCount && <button className="text-sm text-primary p-3" onClick={() => setVisibleCount(v => v + 24)}>Show more events</button>}
        </div>
      ) : (
        <div className="text-center py-20">
          <CalendarDays className="w-12 h-12 text-text-muted mx-auto mb-4 opacity-20" />
          <h3 className="text-[17px] font-semibold text-text-primary mb-1">
            No events found
          </h3>
          <p className="text-[13px] text-text-muted">
            Try adjusting your filters or check back later
          </p>
        </div>
      )}
    </div>
  );
}
