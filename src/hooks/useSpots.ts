"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { subscribeSpots } from "@/lib/firestore";
import { mockSpots } from "@/lib/mock-data";
import type { Spot } from "@/types";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function useSpots() {
  const { user, isDemoMode, loading: authLoading, isFirebaseConfigured } = useAuth();
  const [spots, setSpots] = useState<Spot[]>([]);
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && isFirebaseConfigured && !isDemoMode && !!user;
  const useMockData = isDemoMode || !isFirebaseConfigured;

  useEffect(() => {
    if (authLoading && isFirebaseConfigured && !isDemoMode) {
      return;
    }

    if (useMockData) {
      const timer = window.setTimeout(() => {
        setSpots(mockSpots);
        setLoading(false);
      }, 0);
      return () => window.clearTimeout(timer);
    }

    if (!useFirebase) {
      const timer = window.setTimeout(() => {
        setSpots([]);
        setLoading(false);
      }, 0);
      return () => window.clearTimeout(timer);
    }

    let active = true;
    const unsub = subscribeSpots(
      (next) => {
        window.setTimeout(() => {
          if (!active) return;
          setSpots(next);
          setLoading(false);
        }, 0);
      },
      { sinceMs: WEEK_MS }
    );
    return () => {
      active = false;
      unsub();
    };
  }, [authLoading, isDemoMode, isFirebaseConfigured, useFirebase, useMockData]);

  return { spots, loading };
}
