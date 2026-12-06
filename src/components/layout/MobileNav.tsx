"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useConversations } from "@/hooks/useMessages";
import { CalendarDays, Camera, CarFront, House, Mail } from "lucide-react";

const navItems = [
  { href: "/", label: "Feed", icon: House },
  { href: "/garage", label: "Garage", icon: CarFront },
  { href: "/events", label: "Events", icon: CalendarDays },
  { href: "/spotted", label: "Spotted", icon: Camera },
  { href: "/messages", label: "Messages", icon: Mail },
];

export function MobileNav() {
  const pathname = usePathname();
  const { conversations } = useConversations();
  const unreadMessages = conversations.reduce((sum, item) => sum + item.unread, 0);

  return (
    <nav aria-label="Mobile navigation" className="surface-glass safe-area-bottom fixed inset-x-0 bottom-0 z-40 border-t border-border md:hidden">
      <div className="grid min-h-14 grid-cols-5 px-1">
        {navItems.map(({ href, label, icon: Icon }) => {
          const isActive = pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
          const badge = href === "/messages" ? unreadMessages : 0;
          return (
            <Link
              key={href}
              href={href}
              aria-current={isActive ? "page" : undefined}
              className={`flex min-w-0 flex-col items-center justify-center gap-1 py-1.5 transition-colors ${
                isActive ? "text-[var(--engage-accent)]" : "text-text-muted hover:text-text-primary"
              }`}
            >
              <span className="relative">
                <Icon className="size-5" strokeWidth={isActive ? 2.15 : 1.75} aria-hidden="true" />
                {badge > 0 && (
                  <span className="absolute -top-1 -right-2 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-primary px-0.5 text-[0.56rem] text-white" aria-label={`${badge} unread`}>
                    {badge}
                  </span>
                )}
              </span>
              <span className="text-[0.68rem] leading-tight font-semibold">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
