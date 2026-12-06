"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Bell, Mail, Moon, Search, Sun, type LucideIcon } from "lucide-react";
import { useNotifications } from "@/hooks/useNotifications";
import { useConversations } from "@/hooks/useMessages";
import { AccountMenu } from "./AccountMenu";
import { BrandMark } from "./BrandMark";

const toolbarControl = "relative grid size-10 shrink-0 place-items-center rounded-md text-text-secondary hover:bg-surface-hover hover:text-text-primary sm:size-11";

function ToolbarLink({ href, label, icon: Icon, unread = 0, className = "" }: {
  href: string;
  label: string;
  icon: LucideIcon;
  unread?: number;
  className?: string;
}) {
  return (
    <Link href={href} aria-label={unread ? `${label}, ${unread} unread` : label} title={label} className={`${toolbarControl} ${className}`}>
      <Icon className="size-5" strokeWidth={1.75} aria-hidden="true" />
      {unread > 0 && <span className="absolute top-2 right-2 size-2 rounded-full bg-primary" />}
    </Link>
  );
}

export function Navbar() {
  const { setTheme, resolvedTheme } = useTheme();
  const { unreadCount } = useNotifications({ intervalMs: 3000 });
  const { conversations } = useConversations();
  const unreadMessages = conversations.reduce((sum, item) => sum + item.unread, 0);
  const [query, setQuery] = useState("");
  const router = useRouter();

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = query.trim();
    if (term) router.push(`/search?q=${encodeURIComponent(term)}`);
  }

  return (
    <header className="surface-glass sticky top-0 z-40 border-b border-border">
      <div className="grid h-[calc(var(--app-header-height)-1px)] grid-cols-[minmax(0,1fr)_auto] items-center px-3 sm:px-4 md:grid-cols-[var(--app-sidebar-width)_minmax(0,1fr)_auto] md:pl-0 md:pr-5">
        <BrandMark className="w-fit md:w-full md:border-r md:border-border md:px-6" />

        <form onSubmit={search} role="search" className="relative mx-6 hidden max-w-[50rem] md:block">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-text-muted" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search NCSM"
            placeholder="Search NCSM"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-11 w-full rounded-lg border border-border bg-surface px-4 pl-11 text-sm text-text-primary placeholder:text-text-muted hover:border-[var(--text-muted)]"
          />
        </form>

        <nav aria-label="Account and activity" className="flex items-center gap-0.5 sm:gap-1">
          <ToolbarLink href="/search" label="Search" icon={Search} className="md:hidden" />
          <ToolbarLink href="/messages" label="Messages" icon={Mail} unread={unreadMessages} className="hidden md:grid" />
          <ToolbarLink href="/notifications" label="Notifications" icon={Bell} unread={unreadCount} />
          <button
            type="button"
            aria-label="Toggle theme"
            title="Toggle theme"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            className={toolbarControl}
          >
            <Moon className="theme-moon size-[1.125rem]" strokeWidth={1.8} aria-hidden="true" />
            <Sun className="theme-sun size-[1.125rem]" strokeWidth={1.8} aria-hidden="true" />
          </button>
          <div className="ml-1 border-l border-border pl-1.5 sm:ml-2 sm:pl-2.5">
            <AccountMenu />
          </div>
        </nav>
      </div>
    </header>
  );
}
