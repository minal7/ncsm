"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useNotifications } from "@/hooks/useNotifications";
import { useConversations } from "@/hooks/useMessages";
import { Bell, CalendarDays, Camera, CarFront, House, Mail, Settings, UserRound } from "lucide-react";

const navItems = [
  { href: "/", label: "Feed", icon: House },
  { href: "/garage", label: "Garage", icon: CarFront },
  { href: "/events", label: "Events", icon: CalendarDays },
  { href: "/spotted", label: "Spotted", icon: Camera },
  { href: "/messages", label: "Messages", icon: Mail },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/profile", label: "Profile", icon: UserRound },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const { unreadCount } = useNotifications({ intervalMs: 3000 });
  const { conversations } = useConversations();
  const unreadMessages = conversations.reduce((sum, item) => sum + item.unread, 0);

  return (
    <aside className="fixed inset-y-0 left-0 top-[var(--app-header-height)] hidden w-[var(--app-sidebar-width)] flex-col overflow-y-auto border-r border-border bg-background md:flex">
      <nav aria-label="Community navigation" className="space-y-1 p-4 pt-6">
        {navItems.map(({ href, label, icon: Icon }) => {
          const isActive = pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
          const badge = href === "/notifications" ? unreadCount : href === "/messages" ? unreadMessages : 0;
          return (
            <Link
              key={href}
              href={href}
              aria-current={isActive ? "page" : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-md border-l-[3px] px-3 text-[0.9375rem] font-medium transition-colors ${
                isActive
                  ? "border-primary bg-primary/10 text-[var(--engage-accent)]"
                  : "border-transparent text-text-secondary hover:bg-surface-hover hover:text-text-primary"
              }`}
            >
              <Icon className="size-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              {label}
              {badge > 0 && (
                <span className="ml-auto rounded-full bg-primary/15 px-1.5 text-xs font-semibold text-text-primary" aria-label={`${badge} unread`}>
                  {badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <footer className="mx-4 mt-auto flex flex-wrap gap-x-3 gap-y-2 border-t border-border px-2 py-5 text-xs text-text-muted">
        <Link href="/about" className="hover:text-text-primary">About</Link>
        <Link href="/terms" className="hover:text-text-primary">Terms</Link>
        <Link href="/privacy" className="hover:text-text-primary">Privacy</Link>
      </footer>
    </aside>
  );
}
