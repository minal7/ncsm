"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";

export function DemoBanner() {
  const { isDemoMode, isFirebaseConfigured, setDemoMode, user } = useAuth();
  const router = useRouter();
  if (!isDemoMode || user) return null;

  return (
    <aside aria-label="Demo mode" className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-border bg-surface px-3.5 py-1.5 sm:mb-6 sm:px-4">
      <p className="py-1.5 text-xs text-text-secondary sm:text-sm">
        <strong className="font-semibold text-text-primary">Demo mode</strong>
        <span className="hidden sm:inline"> · Sample content. Your changes stay in this demo.</span>
      </p>
      <div className="flex items-center gap-2 text-xs font-semibold sm:gap-4 sm:text-sm">
        <button
          type="button"
          onClick={() => {
            setDemoMode(false);
            router.push("/");
          }}
          className="min-h-9 whitespace-nowrap rounded-md px-1.5 text-text-secondary hover:bg-surface-hover hover:text-text-primary"
        >
          Exit demo
        </button>
        {isFirebaseConfigured && (
          <Link href="/signin" className="inline-flex min-h-9 items-center whitespace-nowrap text-[var(--engage-accent)] hover:underline">
            Join NCSM
          </Link>
        )}
      </div>
    </aside>
  );
}
