"use client";

import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useCallback, useState } from "react";
import Script from "next/script";
import { Car, Loader2, Sparkles, AlertCircle } from "lucide-react";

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
  const { user, signIn, signInWithAccessToken, signingIn, isDemoMode, setDemoMode, authError } =
    useAuth();
  const router = useRouter();
  const tokenClientRef = useRef<GoogleTokenClient | null>(null);
  const [gsiLoaded, setGsiLoaded] = useState(false);

  useEffect(() => {
    if (user) router.replace("/");
    else if (isDemoMode) router.replace("/");
  }, [user, isDemoMode, router]);

  const handleTokenResponse = useCallback(
    async (response: GoogleTokenResponse) => {
      if (response.error) return;
      if (response.access_token) {
        const result = await signInWithAccessToken(response.access_token);
        if (result.user) {
          router.replace(result.isNew ? "/onboarding" : "/");
        }
      }
    },
    [signInWithAccessToken, router]
  );

  const initializeGSI = useCallback(() => {
    if (!window.google || !GOOGLE_CLIENT_ID) return false;

    tokenClientRef.current = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: "openid email profile",
      callback: handleTokenResponse,
    });
    return true;
  }, [handleTokenResponse]);

  const handleGsiReady = useCallback(() => {
    if (initializeGSI()) {
      setGsiLoaded(true);
    }
  }, [initializeGSI]);

  useEffect(() => {
    if (window.google && GOOGLE_CLIENT_ID) {
      const timeoutId = window.setTimeout(handleGsiReady, 0);
      return () => window.clearTimeout(timeoutId);
    }
  }, [handleGsiReady]);

  const handleGoogleSignIn = () => {
    tokenClientRef.current?.requestAccessToken({ prompt: "consent" });
  };

  const handleEmulatorSignIn = async () => {
    const result = await signIn();
    if (result.user) {
      router.replace(result.isNew ? "/onboarding" : "/");
    }
  };

  if (user || isDemoMode) {
    return (
      <div className="min-h-[calc(100vh-200px)] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-5 h-5 text-text-muted animate-spin" />
          <p className="text-[13px] text-text-muted">Redirecting...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      {!USE_EMULATOR && (
        <Script
          src="https://accounts.google.com/gsi/client"
          strategy="afterInteractive"
          onLoad={handleGsiReady}
        />
      )}
      <div className="min-h-[calc(100vh-200px)] flex items-center justify-center">
        <div className="w-full max-w-sm">
          <div className="text-center animate-slide-up">
            <div className="w-16 h-16 mx-auto rounded-[18px] bg-gradient-to-br from-primary to-accent flex items-center justify-center mb-8 shadow-elevated">
              <Car className="w-8 h-8 text-white" />
            </div>

            <h1 className="text-[28px] font-bold tracking-tight text-text-primary mb-2">
              Welcome to <span className="gradient-text">NCSM</span>
            </h1>
            <p className="text-[14px] text-text-muted mb-10 leading-relaxed max-w-xs mx-auto">
              The ultimate car enthusiast community. Share your rides, discover
              events, and connect with fellow gearheads.
            </p>

            {authError && (
              <div className="flex items-start gap-2.5 p-3.5 mb-5 bg-danger/8 rounded-xl text-left animate-fade-in">
                <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
                <p className="text-[12px] text-danger">{authError}</p>
              </div>
            )}

            <div className="space-y-3">
              {USE_EMULATOR ? (
                <button
                  onClick={handleEmulatorSignIn}
                  disabled={signingIn}
                  className="w-full flex items-center justify-center gap-3 px-4 py-3 bg-surface border border-border rounded-xl text-[14px] font-medium text-text-primary hover:bg-surface-hover shadow-subtle hover:shadow-elevated transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {signingIn ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Signing in...
                    </>
                  ) : (
                    <>
                      <GoogleIcon className="w-5 h-5" />
                      Sign in (Auth Emulator)
                    </>
                  )}
                </button>
              ) : GOOGLE_CLIENT_ID ? (
                <button
                  onClick={handleGoogleSignIn}
                  disabled={signingIn || !gsiLoaded}
                  className="w-full flex items-center justify-center gap-3 px-4 py-3 bg-surface border border-border rounded-xl text-[14px] font-medium text-text-primary hover:bg-surface-hover shadow-subtle hover:shadow-elevated transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {signingIn ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Signing in...
                    </>
                  ) : (
                    <>
                      <GoogleIcon className="w-5 h-5" />
                      Continue with Google
                    </>
                  )}
                </button>
              ) : (
                <p className="text-[12px] text-text-muted p-3.5 bg-surface-hover rounded-xl">
                  Google Sign-In is not configured. Set{" "}
                  <code className="text-[11px] font-mono">NEXT_PUBLIC_GOOGLE_CLIENT_ID</code> in your{" "}
                  <code className="text-[11px] font-mono">.env.local</code> file.
                </p>
              )}

              <button
                onClick={() => setDemoMode(true)}
                disabled={signingIn}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-primary text-white rounded-xl text-[14px] font-medium hover:bg-primary-hover transition-all disabled:opacity-60 hover:scale-[1.01] active:scale-[0.99]"
              >
                <Sparkles className="w-4 h-4" />
                Try Demo Mode
              </button>
            </div>

            <p className="text-[11px] text-text-muted mt-8 leading-relaxed">
              By continuing, you agree to our{" "}
              <a href="/terms" className="text-text-secondary hover:text-primary transition-colors">Terms of Service</a>{" "}
              and{" "}
              <a href="/privacy" className="text-text-secondary hover:text-primary transition-colors">Privacy Policy</a>.
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
