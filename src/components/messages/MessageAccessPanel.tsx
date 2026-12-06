"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Fingerprint, LockKeyhole, Loader2 } from "lucide-react";
import type { useMessageEncryption } from "@/hooks/useMessageEncryption";

const pinPattern = /^[0-9]{4}$/;
const fieldClass = "mt-2 w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm text-text-primary";

function PinField({ id, label, value, onChange }: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label htmlFor={id} className="block text-sm font-semibold text-text-primary">
      {label}
      <input
        id={id}
        type="password"
        inputMode="numeric"
        pattern="[0-9]{4}"
        maxLength={4}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/[^0-9]/g, "").slice(0, 4))}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        required
        className={`${fieldClass} font-mono tracking-[0.2em]`}
      />
    </label>
  );
}

export function MessageAccessPanel({ status, attemptsRemaining, legacyPasskey, legacyCode, createPin, unlockPin, unlockLegacy, retry, onBack, managePin }:
  ReturnType<typeof useMessageEncryption> & { onBack?: () => void; managePin?: boolean }
) {
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const creating = status === "standard" || status === "legacy-ready";
  const entering = status === "needs-pin" && !managePin;

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const submitPin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!pinPattern.test(pin) || (creating && pin !== confirmPin)) return;
    void run(() => creating ? createPin(pin) : unlockPin(pin));
    setPin("");
    setConfirmPin("");
  };

  const setupText = {
    title: "Set up PIN encryption",
    description: "Use a 4-digit PIN and a passkey to open your messages. New texts are end-to-end encrypted when both people have enabled encryption. Photos and earlier standard texts keep their original protection.",
  };
  const text = {
    loading: { title: "Checking message access", description: "Checking whether this device can open your conversations." },
    ready: {
      title: "PIN encryption is on",
      description: "Use your PIN and passkey to open conversations. New texts are end-to-end encrypted when both people have enabled encryption.",
    },
    standard: setupText,
    "legacy-ready": setupText,
    "needs-pin": {
      title: "Unlock your messages",
      description: "Enter your 4-digit PIN, then unlock with your passkey.",
    },
    "needs-legacy-key": {
      title: "Restore your message key",
      description: "Use your existing passkey or recovery code to open your encrypted history on this device. You can then add a PIN if you choose.",
    },
    locked: {
      title: "Message PIN locked",
      description: "The tenth incorrect PIN permanently disabled recovery for this account. People in the conversation can still have their own copies.",
    },
    "key-unavailable": {
      title: "Encryption key unavailable",
      description: "Open NCSM on the device that holds your message key to read your encrypted history or set up a PIN.",
    },
    error: {
      title: "Couldn’t check message access",
      description: "Try again once your connection is available.",
    },
    unavailable: {
      title: "Sign in to read messages",
      description: "Use your NCSM account to open your conversations.",
    },
  }[managePin && status === "needs-pin" ? "ready" : status];

  return (
    <div className="mx-auto w-full max-w-lg py-4 sm:py-8">
      {onBack ? (
        <button type="button" disabled={busy} onClick={onBack} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-text-secondary hover:text-text-primary">
          <ArrowLeft className="size-4" aria-hidden="true" /> Back to conversation
        </button>
      ) : (
        <Link href="/messages" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-text-secondary hover:text-text-primary">
          <ArrowLeft className="size-4" aria-hidden="true" /> Back to messages
        </Link>
      )}
      <section className="mt-3 rounded-xl border border-border bg-surface p-5 sm:p-7" aria-labelledby="message-access-heading" aria-busy={busy}>
        <LockKeyhole className="mb-4 size-6 text-primary" aria-hidden="true" />
        <h1 id="message-access-heading" className="display-heading text-4xl sm:text-5xl">{text.title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-text-secondary">{text.description}</p>

        {(creating || entering) && (
          <form onSubmit={submitPin} className="mt-6 space-y-4">
            <PinField id="message-pin" label="PIN" value={pin} onChange={setPin} />
            {creating && (
              <PinField id="confirm-message-pin" label="Confirm PIN" value={confirmPin} onChange={setConfirmPin} />
            )}
            {entering && typeof attemptsRemaining === "number" && !error && (
              <p className="text-sm text-text-muted">{attemptsRemaining} {attemptsRemaining === 1 ? "attempt" : "attempts"} remaining</p>
            )}
            {creating && pinPattern.test(confirmPin) && pin !== confirmPin && (
              <p className="text-sm text-danger">Enter the same PIN in both fields.</p>
            )}
            {creating && <p className="text-sm text-text-secondary">Ten incorrect PINs in a row permanently disable recovery of your encrypted history.</p>}
            <button type="submit" disabled={busy || !pinPattern.test(pin) || (creating && pin !== confirmPin)} className="action-primary w-full px-4 text-sm">
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {creating ? "Create PIN and passkey" : "Unlock messages"}
            </button>
          </form>
        )}

        {status === "needs-legacy-key" && (
          <div className="mt-6 space-y-4">
            {legacyPasskey && (
              <button type="button" disabled={busy} onClick={() => void run(() => unlockLegacy())} className="action-primary w-full px-4 text-sm">
                <Fingerprint className="size-4" aria-hidden="true" />
                Use existing passkey
              </button>
            )}
            {legacyCode && (
              <form onSubmit={(event) => { event.preventDefault(); void run(() => unlockLegacy(recoveryCode)); }} className="space-y-4">
                <label htmlFor="message-recovery-code" className="block text-sm font-semibold text-text-primary">
                  Existing recovery code
                  <input id="message-recovery-code" value={recoveryCode} onChange={(event) => setRecoveryCode(event.target.value)} autoComplete="off" spellCheck={false} className={fieldClass} />
                </label>
                <button type="submit" disabled={busy || !recoveryCode.trim()} className="action-secondary w-full px-4 text-sm">
                  Use recovery code
                </button>
              </form>
            )}
          </div>
        )}

        {status === "error" && <button type="button" onClick={retry} className="action-secondary mt-5 px-4 text-sm">Try again</button>}
        {status === "unavailable" && <Link href="/signin" className="action-primary mt-5 px-4 text-sm">Sign in</Link>}
        {status === "loading" && <Loader2 className="mt-5 size-5 animate-spin text-text-muted" role="status" aria-label="Checking access" />}
        {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
      </section>
    </div>
  );
}
