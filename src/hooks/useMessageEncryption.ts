"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { User as AuthUser } from "@/lib/firebase";
import type { User } from "@/types";
import {
  clearMessagePinKeys,
  ensureLocalE2EEKeyPair,
  hasMessagePinKeys,
  normalizeRecoveryCode,
  prepareMessagePinBackup,
  restoreLocalE2EEKeyPairFromBackup,
  restoreLocalKeyWithSecret,
  restoreMessagePinBackup,
} from "@/lib/e2ee";
import { enrollMessagePin, getMessagePinStatus, getUser, unlockMessagePin } from "@/lib/firestore";
import { evaluatePasskeyPrf, registerPasskeyWithPrf } from "@/lib/webauthn-prf";

export type E2EEStatus =
  | "loading"
  | "ready"
  | "standard"
  | "legacy-ready"
  | "needs-legacy-key"
  | "needs-pin"
  | "locked"
  | "key-unavailable"
  | "error"
  | "unavailable";

const STATUS_CHECK_MS = 15_000;

export function useMessageEncryption(user: AuthUser | null, viewId: string) {
  const uid = user?.uid;
  const scope = uid ? `${uid}:${viewId}` : "";
  const [access, setAccess] = useState<{ scope: string; status: E2EEStatus }>({ scope: "", status: "loading" });
  const status = !uid ? "unavailable" : access.scope === scope ? access.status : "loading";
  const pinIsOptional = status === "standard" || status === "legacy-ready" ||
    status === "needs-legacy-key" || status === "key-unavailable";
  const canOpenMessages = pinIsOptional || status === "ready";
  const setStatus = useCallback((status: E2EEStatus) => setAccess({ scope, status }), [scope]);
  const [attemptsRemaining, setAttemptsRemaining] = useState<number>();
  const [legacyPasskey, setLegacyPasskey] = useState(false);
  const [legacyCode, setLegacyCode] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const profileRef = useRef<User | null>(null);
  const sessionRef = useRef<object | null>(null);

  useEffect(() => {
    if (!uid) return;

    const session = {};
    sessionRef.current = session;
    async function initialize(accountId: string) {
      setStatus("loading");
      try {
        const pinStatus = await getMessagePinStatus();
        if (sessionRef.current !== session) return;
        if (pinStatus.status === "locked") {
          clearMessagePinKeys(accountId);
          setAttemptsRemaining(0);
          setStatus("locked");
          return;
        }
        if (pinStatus.status === "active") {
          setAttemptsRemaining(pinStatus.attemptsRemaining);
          setStatus(hasMessagePinKeys(accountId) ? "ready" : "needs-pin");
          return;
        }

        const profile = await getUser(accountId);
        if (sessionRef.current !== session) return;
        profileRef.current = profile;
        if (!profile?.e2eePublicKey) {
          setStatus("standard");
          return;
        }
        const localKey = await ensureLocalE2EEKeyPair(accountId, { allowGenerate: false }).catch(() => null);
        if (sessionRef.current !== session) return;
        const hasPasskey = Boolean(profile?.e2eePasskeyBackup);
        const hasCode = Boolean(profile?.e2eePrivateKeyBackup);
        setLegacyPasskey(hasPasskey);
        setLegacyCode(hasCode);

        if (localKey?.publicKey === profile.e2eePublicKey) {
          setStatus("legacy-ready");
        } else if (hasPasskey || hasCode) {
          setStatus("needs-legacy-key");
        } else {
          setStatus("key-unavailable");
        }
      } catch {
        if (sessionRef.current === session) setStatus("error");
      }
    }

    void initialize(uid);
    return () => {
      sessionRef.current = null;
      profileRef.current = null;
      clearMessagePinKeys(uid);
    };
  }, [uid, reloadKey, setStatus]);

  const verifyAccess = useCallback(async () => {
    const session = sessionRef.current;
    if (!uid || !session) return false;
    const pinStatus = await getMessagePinStatus();
    if (sessionRef.current !== session) return false;
    if (pinStatus.status === "locked") {
      clearMessagePinKeys(uid);
      setAttemptsRemaining(0);
      setStatus("locked");
      return false;
    }
    if (pinStatus.status === "active" && !hasMessagePinKeys(uid)) {
      setAttemptsRemaining(pinStatus.attemptsRemaining);
      setStatus("needs-pin");
      return false;
    }
    return true;
  }, [uid, setStatus]);

  useEffect(() => {
    if (!canOpenMessages) return;
    let checking = false;
    async function refresh() {
      if (checking || document.hidden) return;
      checking = true;
      try {
        await verifyAccess();
      } catch {
        // Keep the already verified session while a status check is offline.
      } finally {
        checking = false;
      }
    }

    const timer = window.setInterval(refresh, STATUS_CHECK_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [canOpenMessages, verifyAccess]);

  const createPin = useCallback(async (pin: string) => {
    const session = sessionRef.current;
    if (!user || !session) throw new Error("Sign in to protect your messages.");
    if (window.location.hostname === "127.0.0.1") {
      throw new Error("Open this local preview at localhost to set up your passkey.");
    }
    const { uid: accountId } = user;
    const passkey = await registerPasskeyWithPrf({
      uid: accountId,
      userName: user.email || user.displayName || accountId,
      displayName: user.displayName || "NCSM user",
    });
    if (!passkey) {
      throw new Error("Use a browser and passkey provider that support encrypted backups. You can also try again if you cancelled.");
    }

    const prepared = await prepareMessagePinBackup(accountId, passkey, profileRef.current?.e2eePublicKey);
    if (sessionRef.current !== session) return;
    try {
      const enrolled = await enrollMessagePin({ pin, ...prepared });
      if (sessionRef.current === session) setAttemptsRemaining(enrolled.attemptsRemaining);
    } catch (error) {
      // If enrollment committed before the connection dropped, do not create a second backup.
      const current = await getMessagePinStatus().catch(() => null);
      if (sessionRef.current === session && current?.status === "active") {
        setAttemptsRemaining(current.attemptsRemaining);
        setStatus("needs-pin");
        return;
      }
      if (sessionRef.current === session && current?.status === "locked") {
        setAttemptsRemaining(0);
        setStatus("locked");
        return;
      }
      throw error;
    }
    if (sessionRef.current !== session) return;
    try {
      await restoreMessagePinBackup(accountId, prepared, passkey.secret, () => sessionRef.current === session);
    } catch {
      // The server accepted enrollment. Retry through unlock if this browser
      // couldn't load the key into memory.
      if (sessionRef.current === session) setStatus("needs-pin");
      return;
    }
    if (sessionRef.current === session) setStatus("ready");
  }, [user, setStatus]);

  const unlockPin = useCallback(async (pin: string) => {
    const session = sessionRef.current;
    if (!uid || !session) throw new Error("Sign in to unlock messages.");
    if (window.location.hostname === "127.0.0.1") {
      throw new Error("Open this local preview at localhost to use your passkey.");
    }
    const result = await unlockMessagePin(pin);
    if (sessionRef.current !== session) return;

    if (result.status === "invalid") {
      setAttemptsRemaining(result.attemptsRemaining);
      const unit = result.attemptsRemaining === 1 ? "attempt" : "attempts";
      throw new Error(`Incorrect PIN. ${result.attemptsRemaining} ${unit} left.`);
    }
    if (result.status === "locked") {
      clearMessagePinKeys(uid);
      setAttemptsRemaining(0);
      setStatus("locked");
      return;
    }
    if (result.status === "none") {
      setReloadKey((key) => key + 1);
      return;
    }

    setAttemptsRemaining(result.attemptsRemaining);
    const secret = await evaluatePasskeyPrf(result.backup);
    if (sessionRef.current !== session) return;
    const pinStatus = await getMessagePinStatus();
    if (sessionRef.current !== session) return;
    if (pinStatus.status === "locked") {
      clearMessagePinKeys(uid);
      setAttemptsRemaining(0);
      setStatus("locked");
      return;
    }
    if (pinStatus.status !== "active") {
      setReloadKey((key) => key + 1);
      return;
    }
    await restoreMessagePinBackup(uid, result, secret, () => sessionRef.current === session);
    if (sessionRef.current === session) setStatus("ready");
  }, [uid, setStatus]);

  const unlockLegacy = useCallback(async (code?: string) => {
    const session = sessionRef.current;
    if (!uid || !session) throw new Error("Sign in to move your encryption key.");
    const profile = profileRef.current;
    if (code != null && profile?.e2eePrivateKeyBackup) {
      await restoreLocalE2EEKeyPairFromBackup(
        uid,
        profile.e2eePrivateKeyBackup,
        normalizeRecoveryCode(code),
        {
          expectedPublicKey: profile.e2eePublicKey,
          canCommit: () => sessionRef.current === session,
        },
      );
    } else if (code == null && profile?.e2eePasskeyBackup) {
      const backup = profile.e2eePasskeyBackup;
      await restoreLocalKeyWithSecret(
        uid,
        backup,
        await evaluatePasskeyPrf(backup),
        {
          expectedPublicKey: profile.e2eePublicKey,
          canCommit: () => sessionRef.current === session,
        },
      );
    } else {
      throw new Error("That backup is unavailable.");
    }
    if (sessionRef.current === session) setStatus("legacy-ready");
  }, [uid, setStatus]);

  const retry = useCallback(() => setReloadKey((key) => key + 1), []);

  return { status, canOpenMessages, pinIsOptional, attemptsRemaining, legacyPasskey, legacyCode, verifyAccess, createPin, unlockPin, unlockLegacy, retry };
}
