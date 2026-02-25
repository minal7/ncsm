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
import { format } from "date-fns";

interface EventCardProps {
  event: CarEvent;
}

const categoryColors: Record<string, string> = {
  "car-show": "bg-purple-500/10 text-purple-500",
  "cars-and-coffee": "bg-amber-500/10 text-amber-500",
  "track-day": "bg-red-500/10 text-red-500",
  cruise: "bg-blue-500/10 text-blue-500",
  auction: "bg-green-500/10 text-green-500",
  "swap-meet": "bg-orange-500/10 text-orange-500",
  drift: "bg-pink-500/10 text-pink-500",
  "drag-race": "bg-red-600/10 text-red-600",
  rally: "bg-emerald-500/10 text-emerald-500",
  meetup: "bg-indigo-500/10 text-indigo-500",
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

  const isPast = new Date(event.date) < new Date();
  const spotsLeft = event.maxAttendees
    ? event.maxAttendees - attendeeCount
    : null;

  const handleAttend = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!rsvpResolved) return;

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
  };

  return (
    <Link href={`/events/${event.id}`} className="block">
      <div className="bg-surface border border-border rounded-2xl overflow-hidden card-hover animate-fade-in">
        <div className="relative">
          <img
            src={event.image}
            alt={event.title}
            className="w-full aspect-[16/9] object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />

          <div className="absolute top-3 left-3">
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-semibold glass ${
                categoryColors[event.category] || "bg-gray-500/10 text-gray-500"
              }`}
            >
              {categoryLabels[event.category] || event.category}
            </span>
          </div>

          <div className="absolute top-3 right-3 bg-white/90 dark:bg-black/70 glass rounded-xl px-3 py-1.5 text-center">
            <div className="text-xs font-bold text-primary uppercase">
              {format(event.date, "MMM")}
            </div>
            <div className="text-lg font-bold text-text-primary">
              {format(event.date, "dd")}
            </div>
          </div>

          <div className="absolute bottom-3 left-3 right-3">
            <h3 className="text-white font-bold text-lg drop-shadow-lg">
              {event.title}
            </h3>
            <div className="flex items-center gap-1 mt-1">
              <MapPin className="w-3 h-3 text-white/80" />
              <span className="text-white/80 text-xs">{event.location}</span>
            </div>
          </div>
        </div>

        <div className="p-4 space-y-3">
          <p className="text-sm text-text-secondary leading-relaxed line-clamp-2">
            {event.description}
          </p>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center gap-1.5 text-xs text-text-muted">
              <Clock className="w-3.5 h-3.5" />
              {format(event.date, "h:mm a")}
              {event.endDate && ` - ${format(event.endDate, "h:mm a")}`}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-text-muted">
              <Users className="w-3.5 h-3.5" />
              {attendeeCount.toLocaleString()} attending
            </div>
          </div>

          {spotsLeft !== null && spotsLeft < 50 && spotsLeft > 0 && (
            <div className="text-xs font-medium text-warning">
              Only {spotsLeft} spots left!
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {event.tags.slice(0, 4).map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 bg-surface-hover text-text-muted text-xs rounded-full"
              >
                #{tag}
              </span>
            ))}
          </div>

          <button
            onClick={handleAttend}
            disabled={isPast || !rsvpResolved}
            className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all ${
              isPast
                ? "bg-surface-hover text-text-muted cursor-not-allowed"
                : !rsvpResolved
                ? "bg-surface-hover border border-border text-text-muted cursor-wait"
                : attending
                ? "bg-success/10 text-success border border-success/20 hover:bg-success/20"
                : "bg-primary text-white hover:bg-primary-hover"
            }`}
          >
            {isPast ? (
              "Event Ended"
            ) : !rsvpResolved ? (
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
                Attend Event
              </>
            )}
          </button>
        </div>
      </div>
    </Link>
  );
}
