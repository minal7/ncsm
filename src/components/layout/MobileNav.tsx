"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useConversations } from "@/hooks/useMessages";
import { Home, Car, CalendarDays, MessageCircle, User, MapPin } from "lucide-react";

const staticNavItems = [
  { href: "/", label: "Feed", icon: Home },
  { href: "/garage", label: "Garage", icon: Car },
  { href: "/spotted", label: "Spotted", icon: MapPin },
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
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 surface-glass border-t border-border safe-area-bottom">
      <div className="flex items-center justify-around h-[52px] px-2">
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 px-4 rounded-xl transition-all relative ${
                isActive
                  ? "text-primary"
                  : "text-text-muted hover:text-text-secondary"
              }`}
            >
              <Icon className="w-[20px] h-[20px]" strokeWidth={isActive ? 2.5 : 1.75} />
              <span className="text-[10px] font-medium">{item.label}</span>
              {item.badge > 0 && (
                <span className="absolute top-0 right-1 w-4 h-4 bg-danger text-white rounded-full text-[9px] font-semibold flex items-center justify-center">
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
