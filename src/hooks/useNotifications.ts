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

type UseNotificationsOptions = {
  intervalMs?: number;
  cacheHistory?: boolean;
  cacheLimit?: number;
};

const NOTIFICATION_CACHE_PREFIX = "ncsm:notifs:v1:";
const DEMO_NOTIFICATION_CACHE_UID = "demo";
const DEFAULT_CACHE_LIMIT = 200;

type CachedNotificationRow = Omit<Notification, "createdAt"> & {
  createdAt: string;
};

function getNotificationCacheKey(uid: string): string {
  return `${NOTIFICATION_CACHE_PREFIX}${uid}`;
}

function toCachedNotificationRow(value: Notification): CachedNotificationRow {
  return {
    id: value.id,
    type: value.type,
    actorName: value.actorName,
    actorPhoto: value.actorPhoto,
    actorId: value.actorId,
    message: value.message,
    targetUrl: value.targetUrl,
    read: value.read,
    createdAt: value.createdAt.toISOString(),
  };
}

function fromCachedNotificationRow(value: unknown): Notification | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (
    typeof row.id !== "string" ||
    (row.type !== "like" &&
      row.type !== "comment" &&
      row.type !== "follow" &&
      row.type !== "event" &&
      row.type !== "mention") ||
    typeof row.actorName !== "string" ||
    typeof row.actorPhoto !== "string" ||
    typeof row.actorId !== "string" ||
    typeof row.message !== "string" ||
    typeof row.targetUrl !== "string" ||
    typeof row.read !== "boolean" ||
    typeof row.createdAt !== "string"
  ) {
    return null;
  }

  const parsedDate = new Date(row.createdAt);
  if (Number.isNaN(parsedDate.getTime())) return null;

  return {
    id: row.id,
    type: row.type,
    actorName: row.actorName,
    actorPhoto: row.actorPhoto,
    actorId: row.actorId,
    message: row.message,
    targetUrl: row.targetUrl,
    read: row.read,
    createdAt: parsedDate,
  };
}

function readNotificationCache(uid: string, limitCount: number): Notification[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(getNotificationCacheKey(uid));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const restored = parsed
      .map(fromCachedNotificationRow)
      .filter((value): value is Notification => Boolean(value));
    return restored.slice(0, Math.max(1, limitCount));
  } catch {
    return [];
  }
}

function writeNotificationCache(uid: string, notifications: Notification[], limitCount: number): void {
  if (typeof window === "undefined") return;
  try {
    const clipped = notifications
      .slice(0, Math.max(1, limitCount))
      .map(toCachedNotificationRow);
    window.sessionStorage.setItem(getNotificationCacheKey(uid), JSON.stringify(clipped));
  } catch {
    // Ignore storage errors (quota/private mode).
  }
}

function mergeNotifications(live: Notification[], cached: Notification[]): Notification[] {
  const seen = new Set<string>();
  const merged: Notification[] = [];

  const append = (row: Notification) => {
    if (seen.has(row.id)) return;
    seen.add(row.id);
    merged.push(row);
  };

  for (const row of live) append(row);
  for (const row of cached) append(row);

  return merged;
}

export function useNotifications(options: UseNotificationsOptions = {}) {
  const { user, isDemoMode, loading: authLoading, isFirebaseConfigured } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const useFirebase = isFirebaseConfigured && !isDemoMode && !!user;
  const useMockData = isDemoMode || !isFirebaseConfigured;
  const intervalMs = options.intervalMs;
  const cacheHistory = Boolean(options.cacheHistory);
  const cacheLimit = options.cacheLimit ?? DEFAULT_CACHE_LIMIT;
  const userId = user?.uid;

  const persistNotifications = useCallback(
    (rows: Notification[]) => {
      if (!cacheHistory) return;
      const cacheUid = userId || (useMockData ? DEMO_NOTIFICATION_CACHE_UID : "");
      if (!cacheUid) return;
      writeNotificationCache(cacheUid, rows, cacheLimit);
    },
    [cacheHistory, userId, useMockData, cacheLimit]
  );

  const setNotificationsAndPersist = useCallback(
    (next: Notification[] | ((prev: Notification[]) => Notification[])) => {
      setNotifications((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        persistNotifications(resolved);
        return resolved;
      });
    },
    [persistNotifications]
  );

  useEffect(() => {
    const defer = (callback: () => void) => {
      const timeoutId = setTimeout(callback, 0);
      return () => clearTimeout(timeoutId);
    };

    if (authLoading && isFirebaseConfigured && !isDemoMode) {
      return defer(() => setLoading(true));
    }

    if (useMockData) {
      return defer(() => {
        const cached = cacheHistory
          ? readNotificationCache(DEMO_NOTIFICATION_CACHE_UID, cacheLimit)
          : [];
        const cachedById = new Map(cached.map((notification) => [notification.id, notification]));
        setNotifications(mockNotifications.map((notification) => cachedById.get(notification.id) || notification));
        setLoading(false);
      });
    }

    if (!user) {
      return defer(() => {
        setNotifications([]);
        setLoading(false);
      });
    }

    let cacheHydrationTimeoutId: ReturnType<typeof setTimeout> | null = null;
    let loadingTimeoutId: ReturnType<typeof setTimeout> | null = null;
    if (cacheHistory) {
      const cached = readNotificationCache(user.uid, cacheLimit);
      if (cached.length > 0) {
        cacheHydrationTimeoutId = setTimeout(() => {
          setNotifications(cached);
          setLoading(false);
        }, 0);
      } else {
        loadingTimeoutId = setTimeout(() => {
          setLoading(true);
        }, 0);
      }
    } else {
      loadingTimeoutId = setTimeout(() => {
        setLoading(true);
      }, 0);
    }

    const unsub = subscribeNotifications(user.uid, (notifs) => {
      setNotificationsAndPersist((prev) =>
        cacheHistory ? mergeNotifications(notifs, prev) : notifs
      );
      setLoading(false);
    }, { intervalMs });
    return () => {
      if (cacheHydrationTimeoutId) {
        clearTimeout(cacheHydrationTimeoutId);
      }
      if (loadingTimeoutId) {
        clearTimeout(loadingTimeoutId);
      }
      unsub();
    };
  }, [
    authLoading,
    isFirebaseConfigured,
    isDemoMode,
    useMockData,
    user,
    useFirebase,
    intervalMs,
    cacheHistory,
    cacheLimit,
    setNotificationsAndPersist,
  ]);

  const markRead = useCallback(
    async (notifId: string) => {
      if (!useFirebase) {
        setNotificationsAndPersist((prev) =>
          prev.map((n) => (n.id === notifId ? { ...n, read: true } : n))
        );
        return;
      }
      await markNotificationRead(notifId);
      setNotificationsAndPersist((prev) =>
        prev.map((n) => (n.id === notifId ? { ...n, read: true } : n))
      );
    },
    [setNotificationsAndPersist, useFirebase]
  );

  const markAllRead = useCallback(async () => {
    if (!useFirebase || !user) {
      setNotificationsAndPersist((prev) => prev.map((n) => ({ ...n, read: true })));
      return;
    }
    await markAllNotificationsRead(user.uid);
    setNotificationsAndPersist((prev) => prev.map((n) => ({ ...n, read: true })));
  }, [setNotificationsAndPersist, useFirebase, user]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return { notifications, loading, markRead, markAllRead, unreadCount };
}
