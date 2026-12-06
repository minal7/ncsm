"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { IncomingCallBanner } from "@/components/calls/IncomingCallBanner";
import { DemoBanner } from "./DemoBanner";
import { MobileNav } from "./MobileNav";
import { Navbar } from "./Navbar";
import { PublicHeader } from "./PublicHeader";
import { PublicFooter } from "./PublicFooter";
import { Sidebar } from "./Sidebar";

export function SiteShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, isDemoMode } = useAuth();
  const accountPage = pathname === "/signin" || pathname === "/onboarding";
  const publicPage = accountPage || (!user && !isDemoMode);

  if (publicPage) {
    const fullWidth = pathname === "/" || accountPage;
    return (
      <div className="public-chrome flex min-h-dvh flex-col bg-background text-text-primary">
        <a className="skip-navigation" href="#main-content">Skip to content</a>
        <PublicHeader accountPage={accountPage} pathname={pathname} />
        <main id="main-content" className={`flex-1 ${fullWidth ? "min-w-0" : "public-frame w-full py-8 sm:py-10"}`}>
          {children}
        </main>
        {!accountPage && <PublicFooter />}
      </div>
    );
  }

  return (
    <div className="app-shell min-h-dvh bg-background">
      <a className="skip-navigation" href="#main-content">Skip to content</a>
      <Navbar />
      <IncomingCallBanner />
      <Sidebar />
      <main id="main-content" className="min-w-0 pb-24 md:ml-[var(--app-sidebar-width)] md:pb-12">
        <div className={`mx-auto px-4 py-6 sm:px-6 sm:py-8 xl:px-8 ${pathname === "/" ? "max-w-[82rem]" : "max-w-6xl"}`}>
          <DemoBanner />
          {children}
        </div>
      </main>
      <MobileNav />
    </div>
  );
}
