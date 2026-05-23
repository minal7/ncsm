"use client";

import { useState } from "react";
import { Fingerprint, KeyRound, Loader2, ShieldCheck, Copy, Check } from "lucide-react";
import type { E2EEStatus } from "@/hooks/useMessages";

type Props = {
  status: E2EEStatus;
  passkeyAvailable: boolean;
  onSetup: () => Promise<{ recoveryCode: string }>;
  onUnlockPasskey: () => Promise<void>;
  onUnlockRecovery: (code: string) => Promise<void>;
};

function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return "Something went wrong. Please try again.";
}

export function E2EESetupModal({
  status,
  passkeyAvailable,
  onSetup,
  onUnlockPasskey,
  onUnlockRecovery,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [copied, setCopied] = useState(false);

  // Stay mounted to show the recovery code even after status flips to "ready".
  const showRecovery = recoveryCode.length > 0;
  const visible = showRecovery || status === "needs-setup" || status === "needs-unlock";
  if (!visible) return null;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSetup = () =>
    run(async () => {
      const { recoveryCode: rc } = await onSetup();
      setRecoveryCode(rc);
    });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(recoveryCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be unavailable; the code is still visible to copy manually.
    }
  };

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="w-full max-w-sm rounded-2xl bg-surface shadow-lg p-5">
        {showRecovery ? (
          <>
            <div className="flex items-center gap-2 mb-2">
              <ShieldCheck className="w-5 h-5 text-primary" />
              <h3 className="text-[15px] font-semibold text-text-primary">Save your recovery code</h3>
            </div>
            <p className="text-[12px] text-text-muted mb-3">
              This is the only way to unlock your messages on a device without your passkey. Store
              it somewhere safe — we can&apos;t recover it for you.
            </p>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-hover px-3 py-2.5 mb-3">
              <code className="text-[14px] font-mono tracking-wider text-text-primary break-all">
                {recoveryCode}
              </code>
              <button
                onClick={handleCopy}
                className="shrink-0 p-1.5 rounded-lg hover:bg-surface text-text-muted hover:text-primary transition-colors"
                title="Copy recovery code"
              >
                {copied ? <Check className="w-4 h-4 text-primary" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            <button
              onClick={() => setRecoveryCode("")}
              className="w-full py-2.5 rounded-full bg-primary text-white text-[13px] font-medium hover:bg-primary-hover transition-colors"
            >
              I&apos;ve saved it
            </button>
          </>
        ) : status === "needs-setup" ? (
          <>
            <div className="flex items-center gap-2 mb-2">
              <Fingerprint className="w-5 h-5 text-primary" />
              <h3 className="text-[15px] font-semibold text-text-primary">Set up encrypted messages</h3>
            </div>
            <p className="text-[12px] text-text-muted mb-4">
              {passkeyAvailable
                ? "Unlock messages with your device (Face ID, Touch ID, or screen lock). You'll also get a one-time recovery code as a backup."
                : "We'll generate a recovery code you can use to unlock your messages on any device. Keep it somewhere safe."}
            </p>
            <button
              onClick={handleSetup}
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-full bg-primary text-white text-[13px] font-medium hover:bg-primary-hover disabled:opacity-60 transition-colors"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              {busy ? "Setting up…" : "Set up encryption"}
            </button>
            {error && <p className="mt-3 text-[12px] text-danger">{error}</p>}
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 mb-2">
              <KeyRound className="w-5 h-5 text-primary" />
              <h3 className="text-[15px] font-semibold text-text-primary">Unlock your messages</h3>
            </div>
            <p className="text-[12px] text-text-muted mb-4">
              Your encryption keys aren&apos;t on this device yet. Unlock them to read and send
              messages here.
            </p>
            {passkeyAvailable && (
              <button
                onClick={() => run(onUnlockPasskey)}
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-full bg-primary text-white text-[13px] font-medium hover:bg-primary-hover disabled:opacity-60 transition-colors mb-3"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Fingerprint className="w-4 h-4" />}
                Unlock with this device
              </button>
            )}
            <label className="block text-[11px] text-text-muted mb-1">Or enter your recovery code</label>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-xl bg-surface-hover px-3 py-2.5 text-[13px] font-mono tracking-wider text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-primary mb-3"
            />
            <button
              onClick={() => run(() => onUnlockRecovery(code))}
              disabled={busy || code.trim().length < 4}
              className="w-full py-2.5 rounded-full bg-surface-hover shadow-subtle text-text-primary text-[13px] font-medium hover:bg-surface disabled:opacity-50 transition-colors"
            >
              Unlock with recovery code
            </button>
            {error && <p className="mt-3 text-[12px] text-danger">{error}</p>}
          </>
        )}
      </div>
    </div>
  );
}
