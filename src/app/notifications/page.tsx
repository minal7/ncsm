"use client";

import Link from "next/link";
import { useNotifications } from "@/hooks/useNotifications";
import { Notification } from "@/types";
import { Bell, Heart, MessageCircle, UserPlus, CalendarDays, AtSign, Check, Loader2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

const typeIcons: Record<Notification["type"], typeof Heart> = {
  like: Heart, comment: MessageCircle, follow: UserPlus, event: CalendarDays, mention: AtSign,
};
const typeColors: Record<Notification["type"], string> = {
  like: "bg-danger/10 text-danger", comment: "bg-primary/10 text-primary", follow: "bg-secondary/10 text-secondary",
  event: "bg-accent/10 text-accent", mention: "bg-success/10 text-success",
};

export default function NotificationsPage() {
  const { notifications, loading, markRead, markAllRead, unreadCount } =
    useNotifications({ intervalMs: 2500, cacheHistory: true, cacheLimit: 200 });

  return (
    <div className="max-w-2xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-accent/10 rounded-xl"><Bell className="w-6 h-6 text-accent" /></div>
          <div>
            <h1 className="text-2xl font-bold text-text-primary">Notifications</h1>
            <p className="text-sm text-text-muted">
              {loading ? "Loading notifications..." : unreadCount > 0 ? `${unreadCount} unread` : "All caught up"}
            </p>
          </div>
        </div>
        {unreadCount > 0 && (
          <button onClick={markAllRead} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/10 rounded-lg transition-colors">
            <Check className="w-3.5 h-3.5" /> Mark all read
          </button>
        )}
      </div>
      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 text-primary animate-spin" /></div>
      ) : (
        <div className="bg-surface border border-border rounded-2xl overflow-hidden divide-y divide-border">
          {notifications.length === 0 && (
            <div className="text-center py-12">
              <Bell className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
              <p className="text-sm text-text-muted">No notifications yet</p>
            </div>
          )}
          {notifications.map((notif) => {
            const Icon = typeIcons[notif.type];
            const colorClass = typeColors[notif.type];
            return (
              <Link key={notif.id} href={notif.targetUrl} onClick={() => !notif.read && markRead(notif.id)}
                className={`flex items-start gap-3 p-4 hover:bg-surface-hover transition-colors ${!notif.read ? "bg-primary/5" : ""}`}>
                <div className="relative shrink-0">
                  <img src={notif.actorPhoto} alt={notif.actorName} className="w-10 h-10 rounded-full object-cover" />
                  <div className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center ${colorClass}`}>
                    <Icon className="w-3 h-3" />
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-text-primary">
                    <span className="font-semibold">{notif.actorName}</span>{" "}
                    <span className="text-text-secondary">{notif.message}</span>
                  </p>
                  <p className="text-xs text-text-muted mt-0.5">{formatDistanceToNow(notif.createdAt, { addSuffix: true })}</p>
                </div>
                {!notif.read && <div className="w-2 h-2 bg-primary rounded-full shrink-0 mt-2" />}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
