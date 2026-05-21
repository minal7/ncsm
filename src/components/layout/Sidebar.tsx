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
  MapPin,
} from "lucide-react";

const staticNavItems = [
  { href: "/", label: "Feed", icon: Home },
  { href: "/garage", label: "Garage", icon: Car },
  { href: "/events", label: "Events", icon: CalendarDays },
  { href: "/spotted", label: "Spotted", icon: MapPin },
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
    <aside className="hidden md:flex flex-col fixed left-0 top-14 w-[260px] h-[calc(100vh-56px)] bg-background/50 border-r border-border overflow-y-auto">
      <nav className="p-3 space-y-0.5 mt-2">
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-200 ${
                isActive
                  ? "bg-surface-hover text-text-primary"
                  : "text-text-secondary hover:bg-surface-hover hover:text-text-primary"
              }`}
            >
              <Icon className={`w-[18px] h-[18px] ${isActive ? "text-primary" : ""}`} />
              {item.label}
              {item.badge > 0 && (
                <span className="ml-auto px-1.5 py-0.5 text-[10px] font-semibold bg-danger text-white rounded-full min-w-[18px] text-center">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="mx-4 my-3 border-t border-border" />

      <div className="px-3">
        <div className="flex items-center gap-2 mb-2.5 px-3">
          <TrendingUp className="w-3.5 h-3.5 text-text-muted" />
          <span className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">Trending</span>
        </div>
        <div className="space-y-0.5">
          {trendingTags.map((item) => (
            <Link
              key={item.tag}
              href={`/search?q=${encodeURIComponent(item.tag)}`}
              className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-[13px] text-text-secondary hover:bg-surface-hover hover:text-text-primary transition-colors"
            >
              <Hash className="w-3.5 h-3.5 text-text-muted" />
              <span>{item.tag}</span>
              <span className="ml-auto text-[11px] text-text-muted">{item.count}</span>
            </Link>
          ))}
        </div>
      </div>

      <div className="mt-auto p-4 border-t border-border">
        <p className="text-[11px] text-text-muted text-center leading-relaxed">
          NCSM &copy; 2026 &middot;{" "}
          <Link href="/about" className="hover:text-text-secondary transition-colors">About</Link>{" "}
          &middot;{" "}
          <Link href="/terms" className="hover:text-text-secondary transition-colors">Terms</Link>{" "}
          &middot;{" "}
          <Link href="/privacy" className="hover:text-text-secondary transition-colors">Privacy</Link>
        </p>
      </div>
    </aside>
  );
}
