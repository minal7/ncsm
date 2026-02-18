"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useConversations } from "@/hooks/useMessages";
import { Home, Car, CalendarDays, MessageCircle, User } from "lucide-react";

const staticNavItems = [
  { href: "/", label: "Feed", icon: Home },
  { href: "/garage", label: "Garage", icon: Car },
  { href: "/events", label: "Events", icon: CalendarDays },
  { href: "/messages", label: "Messages", icon: MessageCircle },
  { href: "/profile", label: "Profile", icon: User },
];

export function MobileNav() {
  const pathname = usePathname();
  const { conversations, loading: convLoading } = useConversations();
  const msgUnread = convLoading ? 0 : conversations.reduce((sum, c) => sum + c.unread, 0);

  const navItems = staticNavItems.map((item) => {
    if (item.href === "/messages") return { ...item, badge: msgUnread };
    return { ...item, badge: 0 };
  });

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-surface/90 glass border-t border-border">
      <div className="flex items-center justify-around h-16 px-2">
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center gap-0.5 py-1 px-3 rounded-xl transition-all relative ${
                isActive
                  ? "text-primary"
                  : "text-text-muted hover:text-text-secondary"
              }`}
            >
              <div
                className={`p-1 rounded-lg transition-colors ${
                  isActive ? "bg-primary/10" : ""
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-medium">{item.label}</span>
              {item.badge > 0 && (
                <span className="absolute -top-0.5 right-0.5 w-4 h-4 bg-danger text-white rounded-full text-[9px] font-bold flex items-center justify-center">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
