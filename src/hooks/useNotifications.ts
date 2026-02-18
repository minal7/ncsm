"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import {
  subscribeNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from "@/lib/firestore";
import { mockNotifications } from "@/lib/mock-data";
import type { Notification } from "@/types";

export function useNotifications() {
  const { user, isDemoMode, loading: authLoading, isFirebaseConfigured } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const useFirebase = isFirebaseConfigured && !isDemoMode && !!user;
  const useMockData = isDemoMode || !isFirebaseConfigured;

  useEffect(() => {
    if (authLoading && isFirebaseConfigured && !isDemoMode) {
      setLoading(true);
      return;
    }

    if (useMockData) {
      setNotifications(mockNotifications);
      setLoading(false);
      return;
    }

    if (!user) {
      setNotifications([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsub = subscribeNotifications(user.uid, (notifs) => {
      setNotifications(notifs);
      setLoading(false);
    });
    return () => unsub();
  }, [authLoading, isFirebaseConfigured, isDemoMode, useMockData, user, useFirebase]);

  const markRead = useCallback(
    async (notifId: string) => {
      if (!useFirebase) {
        setNotifications((prev) =>
          prev.map((n) => (n.id === notifId ? { ...n, read: true } : n))
        );
        return;
      }
      await markNotificationRead(notifId);
    },
    [useFirebase]
  );

  const markAllRead = useCallback(async () => {
    if (!useFirebase || !user) {
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      return;
    }
    await markAllNotificationsRead(user.uid);
  }, [useFirebase, user]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return { notifications, loading, markRead, markAllRead, unreadCount };
}
