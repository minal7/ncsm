"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useNotifications } from "@/hooks/useNotifications";
import { useConversations } from "@/hooks/useMessages";
import {
  Home,
  Car,
  CalendarDays,
  User,
  Sparkles,
  TrendingUp,
  Hash,
  MessageCircle,
  Bell,
  Search,
  Settings,
} from "lucide-react";

const staticNavItems = [
  { href: "/", label: "Feed", icon: Home },
  { href: "/garage", label: "Garage", icon: Car },
  { href: "/events", label: "Events", icon: CalendarDays },
  { href: "/messages", label: "Messages", icon: MessageCircle },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/search", label: "Search", icon: Search },
  { href: "/profile", label: "Profile", icon: User },
  { href: "/ai-assistant", label: "AI Assistant", icon: Sparkles },
  { href: "/settings", label: "Settings", icon: Settings },
];

const trendingTags = [
  { tag: "JDM", count: "2.4k" },
  { tag: "TrackDay", count: "1.8k" },
  { tag: "Muscle", count: "1.5k" },
  { tag: "StanceNation", count: "1.2k" },
  { tag: "ElectricCars", count: "987" },
  { tag: "RestoMod", count: "856" },
];

export function Sidebar() {
  const pathname = usePathname();
  const { unreadCount: notifUnread, loading: notifLoading } = useNotifications({ intervalMs: 3000 });
  const { conversations, loading: convLoading } = useConversations();
  const msgUnread = convLoading ? 0 : conversations.reduce((sum, c) => sum + c.unread, 0);
  const notifBadge = notifLoading ? 0 : notifUnread;

  const navItems = staticNavItems.map((item) => {
    if (item.href === "/notifications") return { ...item, badge: notifBadge };
    if (item.href === "/messages") return { ...item, badge: msgUnread };
    return { ...item, badge: 0 };
  });

  return (
    <aside className="hidden md:flex flex-col fixed left-0 top-16 w-64 h-[calc(100vh-64px)] bg-surface border-r border-border overflow-y-auto">
      <nav className="p-4 space-y-1">
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all ${
                isActive
                  ? "bg-primary/10 text-primary"
                  : "text-text-secondary hover:bg-surface-hover hover:text-text-primary"
              }`}
            >
              <Icon className={`w-5 h-5 ${isActive ? "text-primary" : ""}`} />
              {item.label}
              {item.badge > 0 && (
                <span className="ml-auto px-1.5 py-0.5 text-[10px] font-bold bg-danger text-white rounded-full min-w-[18px] text-center">
                  {item.badge}
                </span>
              )}
              {isActive && item.badge === 0 && (
                <div className="ml-auto w-1.5 h-1.5 rounded-full bg-primary" />
              )}
            </Link>
          );
        })}
      </nav>

      <div className="mx-4 my-2 border-t border-border" />

      <div className="p-4">
        <div className="flex items-center gap-2 mb-3">
          <TrendingUp className="w-4 h-4 text-accent" />
          <span className="text-sm font-semibold text-text-primary">Trending</span>
        </div>
        <div className="space-y-1">
          {trendingTags.map((item) => (
            <Link
              key={item.tag}
              href={`/search?q=${encodeURIComponent(item.tag)}`}
              className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm text-text-secondary hover:bg-surface-hover hover:text-text-primary transition-colors"
            >
              <Hash className="w-3.5 h-3.5 text-text-muted" />
              <span>{item.tag}</span>
              <span className="ml-auto text-xs text-text-muted">{item.count}</span>
            </Link>
          ))}
        </div>
      </div>

      <div className="mt-auto p-4 border-t border-border">
        <p className="text-xs text-text-muted text-center">
          NCSM &copy; 2026 &middot;{" "}
          <Link href="/about" className="hover:text-primary transition-colors">About</Link>{" "}
          &middot;{" "}
          <Link href="/terms" className="hover:text-primary transition-colors">Terms</Link>{" "}
          &middot;{" "}
          <Link href="/privacy" className="hover:text-primary transition-colors">Privacy</Link>
        </p>
      </div>
    </aside>
  );
}
