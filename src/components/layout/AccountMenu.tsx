"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, LogOut, Settings, Sparkles, UserRound } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Avatar } from "./Avatar";

const accountLinks = [
  { href: "/profile", label: "My profile", icon: UserRound },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/ai-assistant", label: "AI Assistant", icon: Sparkles },
];

export function AccountMenu() {
  const { user, isDemoMode, logOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  const signOut = async () => {
    setSigningOut(true);
    setError(false);
    try {
      await logOut();
      router.push(isDemoMode ? "/" : "/signin");
    } catch {
      setError(true);
    } finally {
      setSigningOut(false);
    }
  };

  const name = user?.displayName || "Demo account";
  return (
    <div
      ref={menuRef}
      className="relative"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          triggerRef.current?.focus();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label="Account"
        aria-expanded={open}
        aria-controls="account-links"
        onClick={() => setOpen(!open)}
        className="flex min-h-11 items-center gap-1.5 rounded-md p-1.5 text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary sm:gap-2"
      >
        <Avatar src={user?.photoURL} name={name} className="size-7 bg-primary/15 text-text-primary sm:size-8" />
        <ChevronDown className="hidden size-3.5 sm:block" aria-hidden="true" />
      </button>
      <div
        id="account-links"
        hidden={!open}
        className="absolute top-full right-0 mt-2 w-56 rounded-lg border border-border bg-surface-elevated shadow-float"
      >
        <div className="border-b border-border px-4 py-3">
          <p className="truncate text-sm font-semibold text-text-primary">{name}</p>
          {user?.email && <p className="truncate text-xs text-text-muted">{user.email}</p>}
        </div>
        <div className="p-1.5">
          {accountLinks.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} onClick={() => setOpen(false)} className="flex min-h-10 items-center gap-2.5 rounded-md px-2.5 text-sm text-text-secondary hover:bg-surface-hover hover:text-text-primary">
              <Icon className="size-4" aria-hidden="true" /> {label}
            </Link>
          ))}
          <button
            type="button"
            onClick={signOut}
            disabled={signingOut}
            className="flex min-h-10 w-full items-center gap-2.5 rounded-md px-2.5 text-sm text-text-secondary hover:bg-surface-hover hover:text-text-primary disabled:opacity-60"
          >
            <LogOut className="size-4" aria-hidden="true" /> {signingOut ? "Signing out…" : isDemoMode ? "Exit demo" : "Sign out"}
          </button>
          {error && <p role="alert" className="px-2 text-xs text-danger">Sign-out failed. Please try again.</p>}
        </div>
      </div>
    </div>
  );
}
