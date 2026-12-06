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
  "car-show": "bg-secondary/10 text-secondary",
  "cars-and-coffee": "bg-warning/10 text-warning",
  "track-day": "bg-danger/10 text-danger",
  cruise: "bg-primary/10 text-primary",
  auction: "bg-success/10 text-success",
  "swap-meet": "bg-warning/10 text-warning",
  drift: "bg-accent/10 text-accent",
  "drag-race": "bg-danger/10 text-danger",
  rally: "bg-success/10 text-success",
  meetup: "bg-secondary/10 text-secondary",
};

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
      if (useFirebase && user) {
        if (attending) {
          await rsvpEvent(event.id, user.uid, {
            status: "not-going",
            guestCount: 0,
            carsToDisplay: [],
            userName: user.displayName || "User",
            userPhoto: user.photoURL || "",
          });
          setAttending(false);
          setAttendeeCount((c) => Math.max(0, c - 1));
        } else {
          await rsvpEvent(event.id, user.uid, {
            status: "going",
            guestCount: 0,
            carsToDisplay: [],
            userName: user.displayName || "User",
            userPhoto: user.photoURL || "",
          });
          setAttending(true);
          setAttendeeCount((c) => c + 1);
        }
      } else {
        setAttending((prev) => {
          setAttendeeCount((count) => (prev ? Math.max(0, count - 1) : count + 1));
          return !prev;
        });
      }
    } catch {
      setRsvpError("Could not update your RSVP. Please try again.");
    } finally {
      setRsvpSaving(false);
    }
  };

  return (
      <article className="bg-surface rounded-2xl shadow-subtle overflow-hidden card-hover animate-fade-in">
        <Link href={`/events/${event.id}`} className="relative block bg-slate-700">
          {event.image ? <img
            src={event.image}
            alt={event.title}
            className="w-full aspect-[16/9] object-cover"
          /> : <div className="h-44" />}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />

          <div className="absolute top-3 left-3">
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold glass ${
                categoryColors[event.category] || "bg-surface-hover/80 text-text-muted"
              }`}
            >
              {categoryLabels[event.category] || event.category}
            </span>
          </div>

          <div className="absolute top-3 right-3 bg-white/90 dark:bg-black/70 glass rounded-xl px-3 py-1.5 text-center min-w-[48px]">
            <div className="text-[10px] font-bold text-primary uppercase tracking-wide">
              {eventDate(event, { month: "short" })}
            </div>
            <div className="text-[17px] font-bold text-text-primary leading-tight">
              {eventDate(event, { day: "2-digit" })}
            </div>
          </div>

          <div className="absolute bottom-3 left-4 right-4">
            <h3 className="text-white font-semibold text-[17px] tracking-tight drop-shadow-lg">
              {event.title}
            </h3>
            <div className="flex items-center gap-1 mt-1">
              <MapPin className="w-3 h-3 text-white/70" />
              <span className="text-white/70 text-[11px]">{event.location}</span>
            </div>
          </div>
        </Link>

        <div className="p-4 space-y-3">
          <EventSources sources={event.sources} />
          <p className="text-[13px] text-text-secondary leading-relaxed line-clamp-2">
            {event.description}
          </p>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
              <Clock className="w-3.5 h-3.5" />
              {eventTime(event)}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
              <Users className="w-3.5 h-3.5" />
              {attendeeCount.toLocaleString()} attending
            </div>
          </div>

          {spotsLeft !== null && spotsLeft < 50 && spotsLeft > 0 && (
            <div className="text-[11px] font-medium text-warning">
              Only {spotsLeft} spots left
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {event.tags.slice(0, 4).map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 bg-surface-hover text-text-muted text-[11px] rounded-full"
              >
                #{tag}
              </span>
            ))}
          </div>

          <button
            onClick={handleAttend}
            disabled={isPast || !rsvpResolved || rsvpSaving}
            className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-300 ${
              isPast
                ? "bg-surface-hover text-text-muted cursor-not-allowed"
                : !rsvpResolved || rsvpSaving
                ? "bg-surface-hover text-text-muted cursor-wait"
                : attending
                ? "bg-success/10 text-success hover:bg-success/15"
                : "bg-primary text-white hover:bg-primary-hover"
            }`}
          >
            {isPast ? (
              unavailable ? "No longer scheduled" : "Event Ended"
            ) : !rsvpResolved || rsvpSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Checking RSVP...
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
          {rsvpError && (
            <p role="alert" className="text-[11px] text-danger mt-1">
              {rsvpError}
            </p>
          )}
        </div>
      </article>
  );
}
