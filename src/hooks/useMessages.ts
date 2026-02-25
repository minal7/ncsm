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
  createEncryptedPrivateKeyBackup,
  hasLocalE2EEKeyPair,
  restoreLocalE2EEKeyPairFromBackup,
} from "@/lib/e2ee";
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

type E2EEActionRequired = "unlock" | "setup-backup" | "missing-key";

export function useDirectMessages(conversationId: string) {
  const { user, isDemoMode, loading: authLoading, isFirebaseConfigured } = useAuth();
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [e2eeReady, setE2eeReady] = useState(false);
  const [peerPublicKey, setPeerPublicKey] = useState<string>("");
  const [peerId, setPeerId] = useState<string>("");
  const [hasLocalPrivateKey, setHasLocalPrivateKey] = useState(false);
  const [e2eeActionRequired, setE2eeActionRequired] = useState<E2EEActionRequired | null>(null);
  const [privateKeyBackup, setPrivateKeyBackup] = useState<User["e2eePrivateKeyBackup"]>();
  const useFirebase = isFirebaseConfigured && !isDemoMode && !!user;
  const useMockData = isDemoMode || !isFirebaseConfigured;
  const publicKeyCacheRef = useRef<Record<string, string>>({});
  const knownPeerKeysRef = useRef<Record<string, Set<string>>>({});
  const e2eeEnabled = hasLocalPrivateKey && Boolean(peerPublicKey);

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

  useEffect(() => {
    if (!useFirebase || !user) {
      setE2eeReady(false);
      setHasLocalPrivateKey(false);
      setE2eeActionRequired(null);
      setPrivateKeyBackup(undefined);
      setPeerPublicKey("");
      setPeerId("");
      return;
    }
    let cancelled = false;
    const init = async () => {
      try {
        const me = await getUser(user.uid);
        if (cancelled) return;

        let localPublicKey = "";
        const hasLocalKeyMaterial = hasLocalE2EEKeyPair(user.uid);
        if (hasLocalKeyMaterial) {
          const local = await ensureLocalE2EEKeyPair(user.uid, { allowGenerate: false });
          localPublicKey = local?.publicKey || "";
        }

        if (!localPublicKey && !me?.e2eePublicKey && !me?.e2eePrivateKeyBackup) {
          const generated = await ensureLocalE2EEKeyPair(user.uid, { allowGenerate: true });
          localPublicKey = generated?.publicKey || "";
        }

        if (localPublicKey) {
          publicKeyCacheRef.current[user.uid] = localPublicKey;
          rememberPeerPublicKey(user.uid, localPublicKey);
          if (!me?.e2eePublicKey || me.e2eePublicKey !== localPublicKey) {
            await createOrUpdateUser(user.uid, { e2eePublicKey: localPublicKey }).catch(() => {});
          }
        }

        const nextHasLocalPrivateKey = Boolean(localPublicKey);
        let nextAction: E2EEActionRequired | null = null;
        if (nextHasLocalPrivateKey) {
          if (!me?.e2eePrivateKeyBackup) {
            nextAction = "setup-backup";
          }
        } else if (me?.e2eePrivateKeyBackup) {
          nextAction = "unlock";
        } else if (me?.e2eePublicKey) {
          nextAction = "missing-key";
        }

        const convo = await getConversation(conversationId);
        const nextPeerId = convo?.participants.find((id) => id !== user.uid);
        if (!nextPeerId) {
          if (!cancelled) {
            setHasLocalPrivateKey(nextHasLocalPrivateKey);
            setPrivateKeyBackup(me?.e2eePrivateKeyBackup);
            setE2eeActionRequired(nextAction);
            setPeerId("");
            setPeerPublicKey("");
          }
          return;
        }

        const peerKey = await readPublicKeyForUser(nextPeerId);
        if (!cancelled) {
          setHasLocalPrivateKey(nextHasLocalPrivateKey);
          setPrivateKeyBackup(me?.e2eePrivateKeyBackup);
          setE2eeActionRequired(nextAction);
          setPeerId(nextPeerId);
          if (peerKey) rememberPeerPublicKey(nextPeerId, peerKey);
          setPeerPublicKey(peerKey || "");
        }
      } catch {
        if (!cancelled) {
          setHasLocalPrivateKey(false);
          setPrivateKeyBackup(undefined);
          setE2eeActionRequired(null);
          setPeerId("");
          setPeerPublicKey("");
        }
      } finally {
        if (!cancelled) setE2eeReady(true);
      }
    };

    setE2eeReady(false);
    init();
    return () => {
      cancelled = true;
    };
  }, [useFirebase, user, conversationId, readPublicKeyForUser, rememberPeerPublicKey]);

  const unlockEncryptedMessages = useCallback(
    async (passphrase: string) => {
      if (!useFirebase || !user) {
        throw new Error("Sign in is required.");
      }

      const me = await getUser(user.uid);
      const backup = me?.e2eePrivateKeyBackup || privateKeyBackup;
      if (!backup) {
        throw new Error("No encrypted key backup was found for this account.");
      }

      const { publicKey } = await restoreLocalE2EEKeyPairFromBackup(user.uid, backup, passphrase);
      publicKeyCacheRef.current[user.uid] = publicKey;
      rememberPeerPublicKey(user.uid, publicKey);
      if (!me?.e2eePublicKey || me.e2eePublicKey !== publicKey) {
        await createOrUpdateUser(user.uid, { e2eePublicKey: publicKey });
      }

      setPrivateKeyBackup(backup);
      setHasLocalPrivateKey(true);
      setE2eeActionRequired(null);
    },
    [useFirebase, user, privateKeyBackup, rememberPeerPublicKey]
  );

  const setupEncryptedBackup = useCallback(
    async (passphrase: string) => {
      if (!useFirebase || !user) {
        throw new Error("Sign in is required.");
      }

      const me = await getUser(user.uid);
      const { publicKey, backup } = await createEncryptedPrivateKeyBackup(
        user.uid,
        passphrase,
        me?.e2eePrivateKeyBackup || privateKeyBackup
      );
      await createOrUpdateUser(user.uid, {
        e2eePublicKey: publicKey,
        e2eePrivateKeyBackup: backup,
      });

      publicKeyCacheRef.current[user.uid] = publicKey;
      rememberPeerPublicKey(user.uid, publicKey);
      setPrivateKeyBackup(backup);
      setHasLocalPrivateKey(true);
      setE2eeActionRequired(null);
    },
    [useFirebase, user, privateKeyBackup, rememberPeerPublicKey]
  );

  useEffect(() => {
    if (authLoading && isFirebaseConfigured && !isDemoMode) {
      return;
    }

    if (useMockData) {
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
            const lockedContent = e2eeActionRequired === "unlock"
              ? "Locked encrypted message"
              : e2eeActionRequired === "missing-key"
              ? "Encrypted message (key unavailable on this device)"
              : "Encrypted message";
            return {
              ...msg,
              content: lockedContent,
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
    e2eeActionRequired,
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
          if (e2eeActionRequired === "unlock") {
            throw new Error("Unlock your encrypted key backup before sending messages.");
          }
          if (e2eeActionRequired === "missing-key") {
            throw new Error("This device is missing your encryption key.");
          }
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
      e2eeActionRequired,
    ]
  );

  return {
    messages,
    loading,
    sendMessage: sendMsg,
    unlockEncryptedMessages,
    setupEncryptedBackup,
    e2eeReady,
    e2eeEnabled,
    e2eeActionRequired,
  };
}
