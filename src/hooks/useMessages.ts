"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import {
  subscribeConversations,
  subscribeMessages,
  sendMessage as firestoreSendMessage,
  getOrCreateConversation,
  getConversation,
  getUser,
  createOrUpdateUser,
  markConversationRead,
} from "@/lib/firestore";
import {
  ensureLocalE2EEKeyPair,
  encryptForPeer,
  decryptFromPeer,
  hasLocalE2EEKeyPair,
  regenerateLocalE2EEKeyPair,
  wrapLocalKeyWithSecret,
  restoreLocalKeyWithSecret,
  createEncryptedPrivateKeyBackup,
  restoreLocalE2EEKeyPairFromBackup,
  generateRecoveryCode,
  normalizeRecoveryCode,
} from "@/lib/e2ee";
import {
  isPasskeySupported,
  registerPasskeyWithPrf,
  evaluatePasskeyPrf,
} from "@/lib/webauthn-prf";
import { mockConversations, mockDirectMessages } from "@/lib/mock-data";
import type { Conversation, DirectMessage, User } from "@/types";

type UseConversationsOptions = {
  intervalMs?: number;
};

export function useConversations(options: UseConversationsOptions = {}) {
  const { user, isDemoMode, loading: authLoading, isFirebaseConfigured } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const useFirebase = isFirebaseConfigured && !isDemoMode && !!user;
  const useMockData = isDemoMode || !isFirebaseConfigured;

  useEffect(() => {
    if (authLoading && isFirebaseConfigured && !isDemoMode) {
      return;
    }

    if (useMockData) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setConversations(mockConversations);
      setLoading(false);
      return;
    }

    if (!user) {
      setConversations([]);
      setLoading(false);
      return;
    }

    const unsub = subscribeConversations(user.uid, (convos) => {
      setConversations(convos);
      setLoading(false);
    }, { intervalMs: options.intervalMs });
    return () => unsub();
  }, [authLoading, isFirebaseConfigured, isDemoMode, useMockData, user, options.intervalMs]);

  const startConversation = useCallback(
    async (
      otherId: string,
      otherName: string,
      otherPhoto: string
    ): Promise<string> => {
      if (!useFirebase || !user) return `conv_${otherId}`;
      return getOrCreateConversation(
        user.uid,
        user.displayName || "User",
        user.photoURL || "",
        otherId,
        otherName,
        otherPhoto
      );
    },
    [useFirebase, user]
  );

  return { conversations, loading, startConversation };
}

type SendMessageInput =
  | string
  | {
      content?: string;
      attachmentUrl?: string;
      attachmentType?: "image";
    };

/**
 * E2EE provisioning state for the current device:
 * - loading: still resolving keys/profile
 * - ready: a usable private key is on this device
 * - needs-setup: account has no keys yet (first-time setup)
 * - needs-unlock: account has server backups but this device has no key
 * - unavailable: not applicable (demo/no firebase/no user)
 */
export type E2EEStatus = "loading" | "ready" | "needs-setup" | "needs-unlock" | "unavailable";

export function useDirectMessages(conversationId: string) {
  const { user, isDemoMode, loading: authLoading, isFirebaseConfigured } = useAuth();
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [e2eeStatus, setE2eeStatus] = useState<E2EEStatus>("loading");
  const [peerPublicKey, setPeerPublicKey] = useState<string>("");
  const [peerId, setPeerId] = useState<string>("");
  const [hasLocalPrivateKey, setHasLocalPrivateKey] = useState(false);
  const [passkeyAvailable, setPasskeyAvailable] = useState(false);
  const useFirebase = isFirebaseConfigured && !isDemoMode && !!user;
  const useMockData = isDemoMode || !isFirebaseConfigured;
  const publicKeyCacheRef = useRef<Record<string, string>>({});
  const knownPeerKeysRef = useRef<Record<string, Set<string>>>({});
  const meRef = useRef<User | null>(null);
  const e2eeReady = e2eeStatus !== "loading";
  const e2eeEnabled = hasLocalPrivateKey && Boolean(peerPublicKey);

  useEffect(() => {
    let cancelled = false;
    isPasskeySupported()
      .then((ok) => {
        if (!cancelled) setPasskeyAvailable(ok);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const rememberPeerPublicKey = useCallback((uid: string, key: string) => {
    const normalized = key.trim();
    if (!uid || !normalized) return;
    if (!knownPeerKeysRef.current[uid]) {
      knownPeerKeysRef.current[uid] = new Set<string>();
    }
    knownPeerKeysRef.current[uid]!.add(normalized);
  }, []);

  const getKnownPeerPublicKeys = useCallback((uid: string): string[] => {
    if (!uid) return [];
    const existing = knownPeerKeysRef.current[uid];
    return existing ? [...existing] : [];
  }, []);

  const readPublicKeyForUser = useCallback(async (uid: string): Promise<string | null> => {
    if (publicKeyCacheRef.current[uid]) {
      rememberPeerPublicKey(uid, publicKeyCacheRef.current[uid]!);
      return publicKeyCacheRef.current[uid];
    }
    const profile = await getUser(uid);
    if (!profile?.e2eePublicKey) return null;
    publicKeyCacheRef.current[uid] = profile.e2eePublicKey;
    rememberPeerPublicKey(uid, profile.e2eePublicKey);
    return profile.e2eePublicKey;
  }, [rememberPeerPublicKey]);

  // Resolve key state for this device + conversation. Keys never leave the
  // device unwrapped; cross-device recovery happens via the explicit setup /
  // unlock actions below (passkey or recovery code).
  useEffect(() => {
    if (!useFirebase || !user) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setE2eeStatus("unavailable");
      setHasLocalPrivateKey(false);
      setPeerPublicKey("");
      setPeerId("");
      return;
    }
    let cancelled = false;
    const init = async () => {
      setE2eeStatus("loading");

      // Local key check is offline and authoritative for the "ready" state, so
      // an existing device keeps working even if the profile fetch fails.
      let localPublicKey = "";
      if (hasLocalE2EEKeyPair(user.uid)) {
        const local = await ensureLocalE2EEKeyPair(user.uid, { allowGenerate: false });
        localPublicKey = local?.publicKey || "";
      }

      let me: User | null = null;
      try {
        me = await getUser(user.uid);
      } catch {
        me = null;
      }
      if (cancelled) return;
      meRef.current = me;

      let nextPeerId = "";
      let peerKey = "";
      try {
        const convo = await getConversation(conversationId);
        nextPeerId = convo?.participants.find((id) => id !== user.uid) || "";
        if (nextPeerId) peerKey = (await readPublicKeyForUser(nextPeerId)) || "";
      } catch {
        // Peer resolution failures leave the conversation unencrypted-capable.
      }
      if (cancelled) return;
      setPeerId(nextPeerId);
      setPeerPublicKey(peerKey);
      if (nextPeerId && peerKey) rememberPeerPublicKey(nextPeerId, peerKey);

      if (localPublicKey) {
        publicKeyCacheRef.current[user.uid] = localPublicKey;
        rememberPeerPublicKey(user.uid, localPublicKey);
        // Keep the published public key in sync with this device's key.
        if (me && me.e2eePublicKey !== localPublicKey) {
          await createOrUpdateUser(user.uid, { e2eePublicKey: localPublicKey }).catch(() => {});
        }
        if (!cancelled) {
          setHasLocalPrivateKey(true);
          setE2eeStatus("ready");
        }
        return;
      }

      const hasServerBackup = Boolean(me?.e2eePrivateKeyBackup || me?.e2eePasskeyBackup);
      if (!cancelled) {
        setHasLocalPrivateKey(false);
        setE2eeStatus(hasServerBackup ? "needs-unlock" : "needs-setup");
      }
    };

    init();
    return () => {
      cancelled = true;
    };
  }, [useFirebase, user, conversationId, readPublicKeyForUser, rememberPeerPublicKey]);

  // First-time setup: rotate to a fresh key pair (old keys were exposed),
  // register a passkey for device unlock when supported, and create a
  // recovery-code backup. Returns the recovery code to show once.
  const setupKeys = useCallback(async (): Promise<{ recoveryCode: string }> => {
    if (!user) throw new Error("You must be signed in to set up encryption.");
    const uid = user.uid;
    const { publicKey } = await regenerateLocalE2EEKeyPair(uid);

    const updates: Parameters<typeof createOrUpdateUser>[1] = { e2eePublicKey: publicKey };

    try {
      const passkey = await registerPasskeyWithPrf({
        uid,
        userName: user.email || user.displayName || uid,
        displayName: user.displayName || "NCSM user",
      });
      if (passkey) {
        const wrapped = await wrapLocalKeyWithSecret(uid, passkey.secret);
        updates.e2eePasskeyBackup = {
          version: 1,
          algorithm: "AES-GCM",
          credentialId: passkey.credentialId,
          prfSalt: passkey.prfSalt,
          iv: wrapped.iv,
          ciphertext: wrapped.ciphertext,
        };
      }
    } catch {
      // Passkey registration is best-effort; the recovery code still works.
    }

    const recoveryCode = generateRecoveryCode();
    const { backup } = await createEncryptedPrivateKeyBackup(uid, normalizeRecoveryCode(recoveryCode));
    updates.e2eePrivateKeyBackup = backup;

    await createOrUpdateUser(uid, updates);

    publicKeyCacheRef.current[uid] = publicKey;
    rememberPeerPublicKey(uid, publicKey);
    meRef.current = { ...(meRef.current as User), e2eePublicKey: publicKey };
    setHasLocalPrivateKey(true);
    setE2eeStatus("ready");
    return { recoveryCode };
  }, [user, rememberPeerPublicKey]);

  const finishUnlock = useCallback(
    async (publicKey: string) => {
      if (!user) return;
      const me = meRef.current;
      if (me && me.e2eePublicKey !== publicKey) {
        await createOrUpdateUser(user.uid, { e2eePublicKey: publicKey }).catch(() => {});
      }
      publicKeyCacheRef.current[user.uid] = publicKey;
      rememberPeerPublicKey(user.uid, publicKey);
      setHasLocalPrivateKey(true);
      setE2eeStatus("ready");
    },
    [user, rememberPeerPublicKey]
  );

  const unlockWithPasskey = useCallback(async (): Promise<void> => {
    if (!user) throw new Error("You must be signed in.");
    const me = meRef.current || (await getUser(user.uid));
    meRef.current = me;
    const passkeyBackup = me?.e2eePasskeyBackup;
    if (!passkeyBackup) throw new Error("No passkey is registered for this account.");
    const secret = await evaluatePasskeyPrf({
      credentialId: passkeyBackup.credentialId,
      prfSalt: passkeyBackup.prfSalt,
    });
    const { publicKey } = await restoreLocalKeyWithSecret(user.uid, passkeyBackup, secret);
    await finishUnlock(publicKey);
  }, [user, finishUnlock]);

  const unlockWithRecoveryCode = useCallback(
    async (code: string): Promise<void> => {
      if (!user) throw new Error("You must be signed in.");
      const me = meRef.current || (await getUser(user.uid));
      meRef.current = me;
      const backup = me?.e2eePrivateKeyBackup;
      if (!backup) throw new Error("No recovery backup exists for this account.");
      const { publicKey } = await restoreLocalE2EEKeyPairFromBackup(
        user.uid,
        backup,
        normalizeRecoveryCode(code)
      );
      await finishUnlock(publicKey);
    },
    [user, finishUnlock]
  );

  useEffect(() => {
    if (authLoading && isFirebaseConfigured && !isDemoMode) {
      return;
    }

    if (useMockData) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMessages(mockDirectMessages[conversationId] || []);
      setLoading(false);
      return;
    }

    if (!user) {
      setMessages([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const unsub = subscribeMessages(conversationId, async (incoming) => {
      for (const msg of incoming) {
        if (msg.senderId !== user.uid && msg.senderPublicKey) {
          rememberPeerPublicKey(msg.senderId, msg.senderPublicKey);
        }
        if (msg.senderId === user.uid && peerId && msg.recipientPublicKey) {
          rememberPeerPublicKey(peerId, msg.recipientPublicKey);
        }
      }

      const decrypted = await Promise.all(
        incoming.map(async (msg) => {
          if (!msg.encrypted || !msg.ciphertext || !msg.iv) return msg;

          if (!hasLocalPrivateKey) {
            return {
              ...msg,
              content: "Locked",
              decryptError: true,
            };
          }

          const ownPublicKeyHint = msg.senderId === user.uid ? msg.senderPublicKey : msg.recipientPublicKey;
          const peerKeyCandidates = msg.senderId === user.uid
            ? [
                msg.recipientPublicKey,
                ...getKnownPeerPublicKeys(peerId),
                peerPublicKey,
              ]
            : [
                msg.senderPublicKey,
                ...getKnownPeerPublicKeys(msg.senderId),
              ];

          const uniquePeerKeys = [...new Set(
            peerKeyCandidates.filter((value): value is string => Boolean(value && value.trim()))
          )];

          if (uniquePeerKeys.length === 0 && msg.senderId !== user.uid) {
            const fetchedPeerKey = await readPublicKeyForUser(msg.senderId);
            if (fetchedPeerKey) {
              uniquePeerKeys.push(fetchedPeerKey);
            }
          }

          for (const keyCandidate of uniquePeerKeys) {
            try {
              const content = await decryptFromPeer(
                user.uid,
                keyCandidate,
                msg.ciphertext,
                msg.iv,
                ownPublicKeyHint
              );
              return { ...msg, content, decryptError: false };
            } catch {
              // Try next known key candidate.
            }
          }

          return {
            ...msg,
            content: uniquePeerKeys.length > 0 ? "Unable to decrypt message" : "Encrypted message",
            decryptError: true,
          };
        })
      );
      if (!cancelled) {
        setMessages(decrypted);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [
    authLoading,
    isFirebaseConfigured,
    isDemoMode,
    useMockData,
    conversationId,
    user,
    peerId,
    peerPublicKey,
    hasLocalPrivateKey,
    getKnownPeerPublicKeys,
    rememberPeerPublicKey,
    readPublicKeyForUser,
  ]);

  useEffect(() => {
    if (!useFirebase || !user) return;
    markConversationRead(conversationId, user.uid).catch(() => {});
  }, [useFirebase, user, conversationId, messages.length]);

  const sendMsg = useCallback(
    async (input: SendMessageInput) => {
      const payload = typeof input === "string" ? { content: input } : input;
      const rawContent = (payload.content || "").trim();
      const attachmentUrl = payload.attachmentUrl || "";
      const attachmentType = payload.attachmentType;
      if (!rawContent && !attachmentUrl) return;

      if (!useFirebase || !user) {
        const newMsg: DirectMessage = {
          id: `local_${Date.now()}`,
          conversationId,
          senderId: user?.uid || "1",
          content: rawContent,
          attachmentUrl: attachmentUrl || undefined,
          attachmentType: attachmentType || undefined,
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, newMsg]);
        return;
      }

      let encryptedPayload:
        | {
            ciphertext: string;
            iv: string;
            senderPublicKey: string;
            recipientPublicKey: string;
          }
        | undefined;

      const shouldEncryptText = Boolean(rawContent && peerPublicKey);
      if (shouldEncryptText) {
        if (!e2eeReady) {
          throw new Error("Encryption is still initializing.");
        }
        if (!hasLocalPrivateKey) {
          throw new Error("Encryption keys are unavailable on this device.");
        }
        const encrypted = await encryptForPeer(user.uid, peerPublicKey, rawContent);
        encryptedPayload = {
          ...encrypted,
          recipientPublicKey: peerPublicKey,
        };
      }

      await firestoreSendMessage(conversationId, user.uid, {
        content: encryptedPayload ? "" : rawContent,
        encryptedPayload,
        attachmentUrl: attachmentUrl || undefined,
        attachmentType,
        previewText: rawContent || (attachmentUrl ? "Sent an image" : "Encrypted message"),
      });
    },
    [
      useFirebase,
      user,
      conversationId,
      peerPublicKey,
      e2eeReady,
      hasLocalPrivateKey,
    ]
  );

  return {
    messages,
    loading,
    sendMessage: sendMsg,
    e2eeReady,
    e2eeEnabled,
    e2eeStatus,
    passkeyAvailable,
    setupKeys,
    unlockWithPasskey,
    unlockWithRecoveryCode,
  };
}
