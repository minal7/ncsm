"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { CarEvent } from "@/types";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { rsvpEvent, checkRsvp } from "@/lib/firestore";
import {
  MapPin,
  Users,
  Clock,
  CheckCircle2,
  Plus,
  Loader2,
} from "lucide-react";
import { eventDate, eventTime, eventEnded } from "@/lib/event-directory";
import { EventSources } from "./EventSources";
import { useRouter } from "next/navigation";

interface EventCardProps {
  event: CarEvent;
}

const categoryColors: Record<string, string> = {
  "car-show": "bg-secondary",
  "cars-and-coffee": "bg-warning",
  "track-day": "bg-danger",
  cruise: "bg-primary",
  auction: "bg-success",
  "swap-meet": "bg-warning",
  drift: "bg-accent",
  "drag-race": "bg-danger",
  rally: "bg-success",
  meetup: "bg-secondary",
};

const fallbackImage = "/redesign/events.webp";

const categoryLabels: Record<string, string> = {
  "car-show": "Car Show",
  "cars-and-coffee": "Cars & Coffee",
  "track-day": "Track Day",
  cruise: "Cruise",
  auction: "Auction",
  "swap-meet": "Swap Meet",
  drift: "Drift",
  "drag-race": "Drag Race",
  rally: "Rally",
  meetup: "Meetup",
};

export function EventCard({ event }: EventCardProps) {
  const { user, isDemoMode } = useAuth();
  const useFirebase = isConfigured && !isDemoMode && !!user;
  const [attending, setAttending] = useState(event.isAttending || false);
  const [attendeeCount, setAttendeeCount] = useState(event.attendees);
  const [rsvpResolved, setRsvpResolved] = useState(!useFirebase || !user);
  const [rsvpSaving, setRsvpSaving] = useState(false);
  const [rsvpError, setRsvpError] = useState("");

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setAttendeeCount(event.attendees);
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [event.id, event.attendees]);

  useEffect(() => {
    if (!useFirebase || !user) {
      const timeoutId = window.setTimeout(() => {
        setAttending(Boolean(event.isAttending));
        setRsvpResolved(true);
      }, 0);
      return () => window.clearTimeout(timeoutId);
    }

    let isActive = true;
    let resolveTimeoutId: number | null = null;
    const initId = window.setTimeout(() => {
      if (!isActive) return;
      setRsvpResolved(false);
      resolveTimeoutId = window.setTimeout(() => {
        if (!isActive) return;
        setRsvpResolved(true);
      }, 10_000);

      checkRsvp(event.id, user.uid)
        .then((result) => {
          if (!isActive) return;
          setAttending(result.attending);
        })
        .catch(() => {})
        .finally(() => {
          if (!isActive) return;
          if (resolveTimeoutId != null) {
            window.clearTimeout(resolveTimeoutId);
          }
          setRsvpResolved(true);
        });
    }, 0);

    return () => {
      isActive = false;
      window.clearTimeout(initId);
      if (resolveTimeoutId != null) {
        window.clearTimeout(resolveTimeoutId);
      }
    };
  }, [useFirebase, user, event.id, event.isAttending]);

  const unavailable = event.listingStatus === "withdrawn" || event.listingStatus === "cancelled";
  const isPast = eventEnded(event) || unavailable;
  const router = useRouter();
  const guest = isConfigured && !isDemoMode && !user;
  const spotsLeft = event.maxAttendees
    ? event.maxAttendees - attendeeCount
    : null;

  const handleAttend = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!rsvpResolved || rsvpSaving || isPast) return;
    if (guest) { router.push("/signin"); return; }

    setRsvpSaving(true);
    setRsvpError("");
    try {
      const nextAttending = !attending;
      if (useFirebase && user) {
        await rsvpEvent(event.id, user.uid, {
          status: nextAttending ? "going" : "not-going",
          guestCount: 0,
          carsToDisplay: [],
          userName: user.displayName || "User",
          userPhoto: user.photoURL || "",
        });
      }
      setAttending(nextAttending);
      setAttendeeCount((count) => Math.max(0, count + (nextAttending ? 1 : -1)));
    } catch {
      setRsvpError("Could not update your RSVP. Please try again.");
    } finally {
      setRsvpSaving(false);
    }
  };

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-subtle card-hover animate-fade-in">
      <Link
        href={`/events/${event.id}`}
        aria-labelledby={`event-title-${event.id}`}
        className="group block focus-visible:-outline-offset-2!"
      >
        <img
          src={event.image || fallbackImage}
          alt=""
          loading="lazy"
          onError={({ currentTarget }) => {
            if (currentTarget.getAttribute("src") !== fallbackImage) currentTarget.src = fallbackImage;
          }}
          className="aspect-video w-full bg-surface-hover object-contain"
        />
        <div className="flex items-start justify-between gap-3 px-4 pt-4">
          <div className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
              <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${categoryColors[event.category] || "bg-text-muted"}`} />
              {categoryLabels[event.category] || event.category}
            </span>
            <h3 id={`event-title-${event.id}`} className="mt-1 text-lg leading-snug font-semibold tracking-tight wrap-anywhere text-text-primary group-hover:underline group-focus-visible:underline">
              {event.title}
            </h3>
            {event.location && (
              <p className="mt-1 flex items-start gap-1 text-xs leading-5 text-text-secondary">
                <MapPin aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                <span className="wrap-anywhere">{event.location}</span>
              </p>
            )}
          </div>
          <time dateTime={event.date.toISOString()} className="flex min-w-12 shrink-0 flex-col items-center rounded-xl bg-surface-hover px-2 py-1.5">
            <span className="text-[10px] font-bold tracking-wide text-primary uppercase">
              {eventDate(event, { month: "short" })}
            </span>
            <span className="text-xl leading-tight font-bold text-text-primary">
              {eventDate(event, { day: "2-digit" })}
            </span>
          </time>
        </div>
      </Link>

      <div className="flex flex-1 flex-col gap-3 p-4">
        {event.description.trim() && (
          <p className="line-clamp-2 text-[13px] leading-relaxed wrap-anywhere text-text-secondary">{event.description}</p>
        )}
        {event.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {event.tags.slice(0, 4).map((tag) => (
              <span key={tag} className="max-w-full rounded-full bg-surface-hover px-2 py-0.5 text-[11px] wrap-anywhere text-text-muted">
                #{tag}
              </span>
            ))}
          </div>
        )}

        <div className="mt-auto flex flex-col gap-3">
          <EventSources sources={event.sources} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border pt-3 text-xs text-text-secondary">
            <span className="flex items-center gap-1.5">
              <Clock aria-hidden="true" className="size-3.5 shrink-0" />
              {eventTime(event)}
            </span>
            <span className="flex items-center gap-1.5">
              <Users aria-hidden="true" className="size-3.5 shrink-0" />
              {attendeeCount.toLocaleString()} attending
            </span>
            {spotsLeft !== null && spotsLeft < 50 && spotsLeft > 0 && (
              <span className="font-medium">Only {spotsLeft} spots left</span>
            )}
          </div>
          {rsvpError && <p role="alert" className="text-xs text-danger">{rsvpError}</p>}
          <button
            type="button"
            onClick={handleAttend}
            disabled={isPast || !rsvpResolved || rsvpSaving}
            aria-pressed={guest || isPast ? undefined : attending}
            className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
              isPast
                ? "bg-surface-hover text-text-muted cursor-not-allowed"
                : !rsvpResolved || rsvpSaving
                ? "bg-surface-hover text-text-muted cursor-wait"
                : attending
                ? "bg-success/10 text-text-primary hover:bg-success/15"
                : "bg-primary text-white hover:bg-primary-hover"
            }`}
          >
            {isPast ? (
              unavailable ? "No longer scheduled" : "Event Ended"
            ) : !rsvpResolved || rsvpSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {rsvpSaving ? "Saving RSVP…" : "Checking RSVP…"}
              </>
            ) : attending ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Attending
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" />
                {guest ? "Sign in to attend" : "Attend Event"}
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
