"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useAuth } from "@/contexts/AuthContext";
import { useNotifications } from "@/hooks/useNotifications";
import { useConversations } from "@/hooks/useMessages";
import {
  Sun,
  Moon,
  Search,
  Bell,
  LogOut,
  User,
  ChevronDown,
  Car,
  MessageCircle,
  Settings,
} from "lucide-react";

export function Navbar() {
  const { setTheme, resolvedTheme } = useTheme();
  const { user, logOut, isDemoMode, setDemoMode, loading: authLoading } = useAuth();
  const { unreadCount: notifUnread, loading: notifLoading } = useNotifications({ intervalMs: 3000 });
  const { conversations, loading: convLoading } = useConversations();
  const msgUnread = convLoading ? 0 : conversations.reduce((sum, c) => sum + c.unread, 0);
  const notifBadge = notifLoading ? 0 : notifUnread;
  const [showDropdown, setShowDropdown] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [mounted, setMounted] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setMounted(true);
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  const isLoggedIn = !authLoading && (user || isDemoMode);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  return (
    <nav className="sticky top-0 z-50 bg-surface/80 glass border-b border-border">
      <div className="max-w-full mx-auto px-4 md:px-6">
        <div className="flex items-center justify-between h-16">
          <Link href="/" className="flex items-center gap-2 shrink-0">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-primary to-secondary flex items-center justify-center">
              <Car className="w-5 h-5 text-white" />
            </div>
            <span className="text-xl font-bold gradient-text hidden sm:block">
              NCSM
            </span>
          </Link>

          <form onSubmit={handleSearch} className="hidden md:flex flex-1 max-w-md mx-6">
            <div className="relative w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
              <input
                type="text"
                placeholder="Search cars, people, events..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-surface-hover border border-border rounded-xl text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-all"
              />
            </div>
          </form>

          <div className="flex items-center gap-1.5">
            <Link href="/search" className="p-2 rounded-xl hover:bg-surface-hover transition-colors md:hidden">
              <Search className="w-5 h-5 text-text-secondary" />
            </Link>

            <button
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              className="p-2 rounded-xl hover:bg-surface-hover transition-colors"
              aria-label="Toggle theme"
            >
              {mounted ? (
                resolvedTheme === "dark" ? (
                  <Sun className="w-5 h-5 text-text-secondary" />
                ) : (
                  <Moon className="w-5 h-5 text-text-secondary" />
                )
              ) : (
                <div className="w-5 h-5" />
              )}
            </button>

            {authLoading ? (
              <div className="w-24 h-9 rounded-xl bg-surface-hover animate-pulse" />
            ) : isLoggedIn ? (
              <>
                <Link href="/messages" className="p-2 rounded-xl hover:bg-surface-hover transition-colors relative hidden sm:flex">
                  <MessageCircle className="w-5 h-5 text-text-secondary" />
                  {msgUnread > 0 && (
                    <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-primary rounded-full border-2 border-surface" />
                  )}
                </Link>

                <Link href="/notifications" className="p-2 rounded-xl hover:bg-surface-hover transition-colors relative">
                  <Bell className="w-5 h-5 text-text-secondary" />
                  {notifBadge > 0 && (
                    <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-danger rounded-full border-2 border-surface" />
                  )}
                </Link>

                <div className="relative">
                  <button
                    onClick={() => setShowDropdown(!showDropdown)}
                    className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-xl hover:bg-surface-hover transition-colors"
                  >
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center">
                      {user?.photoURL ? (
                        <img
                          src={user.photoURL}
                          alt="Profile"
                          className="w-8 h-8 rounded-full object-cover"
                        />
                      ) : (
                        <User className="w-4 h-4 text-white" />
                      )}
                    </div>
                    <ChevronDown className="w-4 h-4 text-text-muted hidden sm:block" />
                  </button>

                  {showDropdown && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setShowDropdown(false)} />
                      <div className="absolute right-0 top-full mt-2 w-56 bg-surface-elevated border border-border rounded-xl shadow-lg z-50 overflow-hidden animate-fade-in">
                        <div className="p-3 border-b border-border">
                          <p className="font-medium text-sm text-text-primary">{user?.displayName || "Demo User"}</p>
                          <p className="text-xs text-text-muted">{user?.email || "demo@ncsm.app"}</p>
                        </div>
                        <div className="py-1">
                          <Link href="/profile" onClick={() => setShowDropdown(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-text-secondary hover:bg-surface-hover transition-colors">
                            <User className="w-4 h-4" /> My Profile
                          </Link>
                          <Link href="/messages" onClick={() => setShowDropdown(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-text-secondary hover:bg-surface-hover transition-colors">
                            <MessageCircle className="w-4 h-4" /> Messages
                          </Link>
                          <Link href="/notifications" onClick={() => setShowDropdown(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-text-secondary hover:bg-surface-hover transition-colors">
                            <Bell className="w-4 h-4" /> Notifications
                          </Link>
                          <Link href="/settings" onClick={() => setShowDropdown(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-text-secondary hover:bg-surface-hover transition-colors">
                            <Settings className="w-4 h-4" /> Settings
                          </Link>
                          <hr className="my-1 border-border" />
                          <button
                            onClick={() => { logOut(); setShowDropdown(false); router.push("/signin"); }}
                            className="flex items-center gap-2 px-3 py-2 text-sm text-danger hover:bg-surface-hover transition-colors w-full"
                          >
                            <LogOut className="w-4 h-4" /> Sign Out
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <button onClick={() => setDemoMode(true)} className="px-3 py-1.5 text-sm font-medium text-text-secondary hover:text-text-primary transition-colors hidden sm:block">
                  Demo
                </button>
                <button onClick={() => router.push("/signin")} className="px-4 py-1.5 text-sm font-medium bg-primary text-white rounded-xl hover:bg-primary-hover transition-colors">
                  Sign In
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}
