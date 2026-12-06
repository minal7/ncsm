"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { subscribeEvents, rsvpEvent, checkRsvp } from "@/lib/firestore";
import { mockEvents } from "@/lib/mock-data";
import type { CarEvent } from "@/types";

export function useEvents(eventId?: string) {
  const [error, setError] = useState("");
  const { user, isDemoMode, loading: authLoading, isFirebaseConfigured } = useAuth();
  const [events, setEvents] = useState<CarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && isFirebaseConfigured && !isDemoMode && !!user;
  const useMockData = isDemoMode || !isFirebaseConfigured;

  useEffect(() => {
    if (authLoading && isFirebaseConfigured && !isDemoMode) {
      return;
    }

    if (useMockData) {
      const timer = setTimeout(() => {
        setEvents(mockEvents);
        setLoading(false);
      }, 0);
      return () => clearTimeout(timer);
    }

    const unsub = subscribeEvents((newEvents) => {
      setEvents(newEvents);
      setError("");
      setLoading(false);
    }, { publicOnly: !user, eventId, onError: () => {
      setError("Could not load the event directory. Reload to try again.");
      setLoading(false);
    } });
    return () => {
      unsub();
    };
  }, [authLoading, isFirebaseConfigured, isDemoMode, useMockData, user, useFirebase, eventId]);

  const rsvp = useCallback(
    async (
      eventId: string,
      data: {
        status: "going" | "interested" | "not-going";
        guestCount: number;
        carsToDisplay: string[];
        note?: string;
      }
    ) => {
      if (!useFirebase || !user) {
        setEvents((prev) =>
          prev.map((e) =>
            e.id === eventId
              ? {
                  ...e,
                  isAttending: data.status !== "not-going",
                  attendees:
                    data.status !== "not-going"
                      ? e.attendees + (e.isAttending ? 0 : 1)
                      : e.attendees - (e.isAttending ? 1 : 0),
                }
              : e
          )
        );
        return;
      }
      await rsvpEvent(eventId, user.uid, {
        ...data,
        userName: user.displayName || "User",
        userPhoto: user.photoURL || "",
      });
    },
    [useFirebase, user]
  );

  const getRsvpStatus = useCallback(
    async (eventId: string) => {
      if (!useFirebase || !user) {
        const event = events.find((e) => e.id === eventId);
        return { attending: event?.isAttending || false };
      }
      return checkRsvp(eventId, user.uid);
    },
    [useFirebase, user, events]
  );

  return { events, loading, error, rsvp, getRsvpStatus };
}
