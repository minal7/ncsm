"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { subscribeSpots } from "@/lib/firestore";
import type { Spot } from "@/types";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function useSpots() {
  const { user, isDemoMode, loading: authLoading, isFirebaseConfigured } = useAuth();
  const [spots, setSpots] = useState<Spot[]>([]);
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && isFirebaseConfigured && !isDemoMode && !!user;

  useEffect(() => {
    if (authLoading && isFirebaseConfigured && !isDemoMode) {
      return;
    }

    if (!useFirebase) {
      setSpots([]);
      setLoading(false);
      return;
    }

    const unsub = subscribeSpots(
      (next) => {
        setSpots(next);
        setLoading(false);
      },
      { sinceMs: WEEK_MS }
    );
    return () => unsub();
  }, [authLoading, isDemoMode, isFirebaseConfigured, useFirebase]);

  return { spots, loading };
}
