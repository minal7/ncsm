"use client";

import Link from "next/link";
import { ArrowRight, Camera, CarFront, ChevronRight, MapPin } from "lucide-react";
import type { CarEvent } from "@/types";
import { eventDate, eventEnded } from "@/lib/event-directory";

export function upcomingFeedEvents(events: CarEvent[]) {
  return events
    .filter((event) => !eventEnded(event) && event.listingStatus !== "cancelled" && event.listingStatus !== "withdrawn")
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(0, 2);
}

function EventRow({ event }: { event: CarEvent }) {
  return (
    <Link
      href={`/events/${event.id}`}
      className="group flex items-center gap-3 border-b border-border py-3 last:border-0"
    >
      <span className="grid size-12 shrink-0 content-center place-items-center gap-0.5 rounded-lg border border-border text-center">
        <span className="text-[10px] leading-none font-semibold uppercase tracking-wide text-text-secondary">
          {eventDate(event, { month: "short" })}
        </span>
        <span className="text-lg font-semibold leading-none text-text-primary">
          {eventDate(event, { day: "numeric" })}
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm leading-snug font-semibold text-text-primary group-hover:text-primary">
          {event.title}
        </span>
        <span className="mt-1 flex items-center gap-1 truncate text-[11px] text-text-muted">
          <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
          {event.location}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden="true" />
    </Link>
  );
}

const exploreLinks = [
  { href: "/garage", label: "Community garage", icon: CarFront },
  { href: "/spotted", label: "Spotted", icon: Camera },
];

export function MobileUpcomingEvent({ event }: { event: CarEvent }) {
  return (
    <aside className="rounded-xl border border-border bg-surface px-4 pt-4 lg:hidden" aria-label="Upcoming event">
      <h2 className="text-base font-bold tracking-tight">Coming up</h2>
      <EventRow event={event} />
    </aside>
  );
}

export function FeedDiscovery({ upcoming, loading = false }: { upcoming: CarEvent[]; loading?: boolean }) {
  return (
    <aside className="hidden space-y-4 lg:block" aria-label="NCSM discovery">
      <section className="rounded-xl border border-border bg-surface p-5">
        <h2 className="mb-2 text-2xl leading-none font-black tracking-[-0.04em] text-text-primary">Coming up</h2>
        {loading ? (
          <div className="space-y-3 py-2" role="status" aria-label="Loading upcoming events">
            <div className="h-12 animate-pulse rounded-xl bg-surface-hover" />
            <div className="h-12 animate-pulse rounded-xl bg-surface-hover" />
          </div>
        ) : upcoming.length > 0 ? (
          <div>
            {upcoming.map((event) => <EventRow key={event.id} event={event} />)}
          </div>
        ) : (
          <p className="py-3 text-[12px] leading-relaxed text-text-muted">
            No upcoming meets are listed yet. Browse the event directory for the latest listings.
          </p>
        )}
        <Link href="/events" className="mt-3 inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-[var(--engage-accent)] hover:underline">
          Browse events <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </section>

      <section className="rounded-xl border border-border bg-surface p-5">
        <h2 className="mb-2 text-2xl leading-none font-black tracking-[-0.04em] text-text-primary">Explore NCSM</h2>
        <nav aria-label="Explore NCSM">
          {exploreLinks.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="group flex items-center gap-3 border-b border-border py-3 last:border-0"
            >
              <Icon className="h-4 w-4 text-text-secondary" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-text-primary group-hover:text-primary">{label}</span>
              <ChevronRight className="h-4 w-4 text-text-muted group-hover:text-primary" aria-hidden="true" />
            </Link>
          ))}
        </nav>
      </section>
    </aside>
  );
}
