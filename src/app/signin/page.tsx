"use client";

import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useCallback, useState } from "react";
import Script from "next/script";
import { AccountPanel } from "@/components/layout/AccountPanel";
import Link from "next/link";
import { Loader2, AlertCircle } from "lucide-react";

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";
const USE_EMULATOR =
  process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATOR === "true" ||
  process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATOR === "1";

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}

export default function SignInPage() {
  const {
    user, signIn, signInWithAccessToken, loading, signingIn, isDemoMode,
    setDemoMode, authError, isNewUser, isFirebaseConfigured,
  } = useAuth();
  const router = useRouter();
  const tokenClientRef = useRef<GoogleTokenClient | null>(null);
  const [popupOpen, setPopupOpen] = useState(false);
  const [popupError, setPopupError] = useState<string | null>(null);
  const busy = loading || signingIn || popupOpen;
  const authInitializing = loading && !signingIn && !popupOpen;

  useEffect(() => {
    if (busy) return;
    if (user) router.replace(isNewUser ? "/onboarding" : "/");
  }, [busy, user, isNewUser, router]);

  const handleTokenResponse = useCallback(
    async (response: GoogleTokenResponse) => {
      setPopupOpen(false);
      if (response.error) {
        if (response.error !== "access_denied") {
          setPopupError("Google sign-in failed. Please try again.");
        }
        return;
      }
      if (response.access_token) {
        const result = await signInWithAccessToken(response.access_token);
        if (result.user) {
          router.replace(result.isNew ? "/onboarding" : "/");
        }
      }
    },
    [signInWithAccessToken, router]
  );

  const handleGsiReady = useCallback(() => {
    const oauth = window.google?.accounts?.oauth2;
    if (!oauth || !GOOGLE_CLIENT_ID) return;
    tokenClientRef.current = oauth.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: "openid email profile",
      callback: handleTokenResponse,
      error_callback: ({ type }) => {
        setPopupOpen(false);
        if (type === "popup_failed_to_open") {
          setPopupError("Allow popups for this site and try again.");
        } else if (type !== "popup_closed") {
          setPopupError("Google sign-in failed. Please try again.");
        }
      },
    });
  }, [handleTokenResponse]);

  const handleGoogleSignIn = async () => {
    setPopupError(null);
    const tokenClient = tokenClientRef.current;
    if (tokenClient) {
      try {
        setPopupOpen(true);
        tokenClient.requestAccessToken({ prompt: "consent" });
        return;
      } catch {
        setPopupOpen(false);
      }
    }
    const result = await signIn();
    if (result.user) {
      router.replace(result.isNew ? "/onboarding" : "/");
    }
  };

  if (user) {
    return (
      <div className="min-h-[calc(100vh-200px)] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-5 h-5 text-text-muted animate-spin" />
          <p className="text-[13px] text-text-muted">Redirecting...</p>
        </div>
      </div>
    );
  }

  const googleButtonLabel = USE_EMULATOR ? "Sign in (Auth Emulator)" : "Continue with Google";

  return (
    <>
      {!USE_EMULATOR && GOOGLE_CLIENT_ID && (
        <Script
          src="https://accounts.google.com/gsi/client"
          strategy="afterInteractive"
          onReady={handleGsiReady}
        />
      )}
      <AccountPanel>
        <h1 className="display-heading text-[clamp(3.2rem,6.25vw,6.5rem)] text-text-primary">
          Find your crew.
        </h1>
        <p className="mt-3 max-w-md text-base leading-snug text-text-secondary sm:mt-5 lg:text-xl">
          Join NCSM to share your garage and connect with other drivers.
        </p>

        {(popupError || authError) && (
          <div role="alert" className="mt-5 flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger/10 p-3.5 text-left">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
            <p className="text-sm text-text-primary">{popupError || authError}</p>
          </div>
        )}

        <div className="mt-6 space-y-3 sm:mt-8">
          {isFirebaseConfigured ? (
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={busy}
              aria-busy={busy}
              className="flex min-h-12 w-full items-center justify-center gap-3 rounded-lg bg-[#f4f2ed] px-4 py-3 text-base font-bold text-[#171513] transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-14"
            >
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <GoogleIcon className="h-5 w-5" />}
              {authInitializing ? "Checking session…" : busy ? "Signing in…" : googleButtonLabel}
            </button>
          ) : (
            <p className="rounded-lg border border-border bg-surface p-4 text-sm text-text-secondary">
              Google sign-in is unavailable right now. Please try again later.
            </p>
          )}

          <button
            type="button"
            onClick={() => {
              setDemoMode(true);
              router.replace("/");
            }}
            disabled={busy}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--engage-accent)] underline underline-offset-4 hover:text-text-primary disabled:opacity-60 sm:text-base"
          >
            {isDemoMode ? "Back to demo" : "Explore the demo"}
          </button>
        </div>

        <p className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-text-muted sm:mt-10 sm:text-sm">
          <Link href="/terms" className="underline underline-offset-4 hover:text-text-primary">Terms of Service</Link>
          <Link href="/privacy" className="underline underline-offset-4 hover:text-text-primary">Privacy Policy</Link>
        </p>
      </AccountPanel>
    </>
  );
}
