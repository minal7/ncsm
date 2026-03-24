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
    <nav className="sticky top-0 z-50 surface-glass border-b border-border">
      <div className="max-w-full mx-auto px-4 md:px-6">
        <div className="flex items-center justify-between h-14">
          <Link href="/" className="flex items-center gap-2.5 shrink-0 group">
            <div className="w-8 h-8 rounded-[10px] bg-gradient-to-br from-primary to-accent flex items-center justify-center shadow-subtle transition-transform duration-300 group-hover:scale-105">
              <Car className="w-4 h-4 text-white" />
            </div>
            <span className="text-[17px] font-semibold tracking-tight text-text-primary hidden sm:block">
              NCSM
            </span>
          </Link>

          <form onSubmit={handleSearch} className="hidden md:flex flex-1 max-w-sm mx-8">
            <div className="relative w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
              <input
                type="text"
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-[7px] bg-surface-hover border-none rounded-lg text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all"
              />
            </div>
          </form>

          <div className="flex items-center gap-0.5">
            <Link href="/search" className="p-2 rounded-full hover:bg-surface-hover transition-colors md:hidden">
              <Search className="w-[18px] h-[18px] text-text-secondary" />
            </Link>

            <button
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              className="p-2 rounded-full hover:bg-surface-hover transition-colors"
              aria-label="Toggle theme"
            >
              {mounted ? (
                resolvedTheme === "dark" ? (
                  <Sun className="w-[18px] h-[18px] text-text-secondary" />
                ) : (
                  <Moon className="w-[18px] h-[18px] text-text-secondary" />
                )
              ) : (
                <div className="w-[18px] h-[18px]" />
              )}
            </button>

            {authLoading ? (
              <div className="w-20 h-8 rounded-full bg-surface-hover animate-pulse" />
            ) : isLoggedIn ? (
              <>
                <Link href="/messages" className="p-2 rounded-full hover:bg-surface-hover transition-colors relative hidden sm:flex">
                  <MessageCircle className="w-[18px] h-[18px] text-text-secondary" />
                  {msgUnread > 0 && (
                    <span className="absolute top-1 right-1 w-2 h-2 bg-primary rounded-full" />
                  )}
                </Link>

                <Link href="/notifications" className="p-2 rounded-full hover:bg-surface-hover transition-colors relative">
                  <Bell className="w-[18px] h-[18px] text-text-secondary" />
                  {notifBadge > 0 && (
                    <span className="absolute top-1 right-1 w-2 h-2 bg-danger rounded-full" />
                  )}
                </Link>

                <div className="relative ml-1">
                  <button
                    onClick={() => setShowDropdown(!showDropdown)}
                    className="flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-full hover:bg-surface-hover transition-colors"
                  >
                    <div className="w-7 h-7 rounded-full bg-gradient-to-br from-primary/80 to-accent/80 flex items-center justify-center overflow-hidden">
                      {user?.photoURL ? (
                        <img
                          src={user.photoURL}
                          alt="Profile"
                          className="w-7 h-7 rounded-full object-cover"
                        />
                      ) : (
                        <User className="w-3.5 h-3.5 text-white" />
                      )}
                    </div>
                    <ChevronDown className="w-3 h-3 text-text-muted hidden sm:block" />
                  </button>

                  {showDropdown && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setShowDropdown(false)} />
                      <div className="absolute right-0 top-full mt-2 w-56 bg-surface-elevated border border-border rounded-2xl shadow-float z-50 overflow-hidden animate-fade-in">
                        <div className="p-3.5 border-b border-border">
                          <p className="font-medium text-[13px] text-text-primary">{user?.displayName || "Demo User"}</p>
                          <p className="text-[11px] text-text-muted mt-0.5">{user?.email || "demo@ncsm.app"}</p>
                        </div>
                        <div className="py-1.5">
                          <Link href="/profile" onClick={() => setShowDropdown(false)} className="flex items-center gap-2.5 px-3.5 py-2 text-[13px] text-text-secondary hover:bg-surface-hover transition-colors">
                            <User className="w-4 h-4" /> My Profile
                          </Link>
                          <Link href="/messages" onClick={() => setShowDropdown(false)} className="flex items-center gap-2.5 px-3.5 py-2 text-[13px] text-text-secondary hover:bg-surface-hover transition-colors">
                            <MessageCircle className="w-4 h-4" /> Messages
                          </Link>
                          <Link href="/notifications" onClick={() => setShowDropdown(false)} className="flex items-center gap-2.5 px-3.5 py-2 text-[13px] text-text-secondary hover:bg-surface-hover transition-colors">
                            <Bell className="w-4 h-4" /> Notifications
                          </Link>
                          <Link href="/settings" onClick={() => setShowDropdown(false)} className="flex items-center gap-2.5 px-3.5 py-2 text-[13px] text-text-secondary hover:bg-surface-hover transition-colors">
                            <Settings className="w-4 h-4" /> Settings
                          </Link>
                          <hr className="my-1.5 border-border" />
                          <button
                            onClick={() => { logOut(); setShowDropdown(false); router.push("/signin"); }}
                            className="flex items-center gap-2.5 px-3.5 py-2 text-[13px] text-danger hover:bg-danger/5 transition-colors w-full"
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
              <div className="flex items-center gap-2 ml-2">
                <button onClick={() => setDemoMode(true)} className="px-3 py-1.5 text-[13px] font-medium text-text-secondary hover:text-text-primary transition-colors hidden sm:block">
                  Demo
                </button>
                <button onClick={() => router.push("/signin")} className="px-4 py-1.5 text-[13px] font-medium bg-primary text-white rounded-full hover:bg-primary-hover transition-all hover:scale-[1.02] active:scale-[0.98]">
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
