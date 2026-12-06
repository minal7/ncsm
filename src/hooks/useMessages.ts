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
} from "@/lib/firestore";
import { encryptForPeer, decryptFromPeer } from "@/lib/e2ee";
import { useMessageEncryption } from "./useMessageEncryption";
import { mockConversations, mockDirectMessages } from "@/lib/mock-data";
import type { Conversation, DirectMessage } from "@/types";

const DEMO_MESSAGE_CACHE_PREFIX = "ncsm:demo-messages:v1:";

function readDemoMessages(conversationId: string): DirectMessage[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(`${DEMO_MESSAGE_CACHE_PREFIX}${conversationId}`);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((value) => {
      if (!value || typeof value !== "object") return [];
      const row = value as Record<string, unknown>;
      if (
        typeof row.id !== "string" ||
        typeof row.conversationId !== "string" ||
        typeof row.senderId !== "string" ||
        typeof row.content !== "string" ||
        typeof row.timestamp !== "string"
      ) return [];
      const timestamp = new Date(row.timestamp);
      if (Number.isNaN(timestamp.getTime())) return [];
      return [{
        id: row.id,
        conversationId: row.conversationId,
        senderId: row.senderId,
        content: row.content,
        attachmentUrl: typeof row.attachmentUrl === "string" ? row.attachmentUrl : undefined,
        attachmentType: row.attachmentType === "image" ? "image" : undefined,
        timestamp,
      } satisfies DirectMessage];
    });
  } catch {
    return [];
  }
}

function writeDemoMessages(conversationId: string, messages: DirectMessage[]): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(`${DEMO_MESSAGE_CACHE_PREFIX}${conversationId}`, JSON.stringify(messages));
  } catch {
    // Demo state is best effort in private/quota-limited browsing contexts.
  }
}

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

export function useDirectMessages(conversationId: string) {
  const { user, isDemoMode, loading: authLoading, isFirebaseConfigured } = useAuth();
  const [snapshot, setSnapshot] = useState<{ scope: string; messages: DirectMessage[] } | null>(null);
  const [peer, setPeer] = useState<{ scope: string; uid: string; publicKey: string } | null>(null);
  const useFirebase = isFirebaseConfigured && !isDemoMode && !!user;
  const useMockData = isDemoMode || !isFirebaseConfigured;
  const publicKeyCacheRef = useRef<Record<string, string>>({});
  const knownPeerKeysRef = useRef<Record<string, Set<string>>>({});
  const encryption = useMessageEncryption(useFirebase ? user : null, conversationId);
  const { canOpenMessages, verifyAccess } = encryption;
  const hasLocalPrivateKey = encryption.status === "ready" || encryption.status === "legacy-ready";
  const hasPublishedKey = canOpenMessages && encryption.status !== "standard";
  const scope = `${useMockData ? "demo" : user?.uid}:${conversationId}`;
  const currentPeer = peer?.scope === scope ? peer : null;
  const peerId = currentPeer?.uid || "";
  const peerPublicKey = currentPeer?.publicKey || "";

  let textMode: "standard" | "encrypted" | "checking" | "needs-key" = "standard";
  if (useFirebase && (!canOpenMessages || (hasPublishedKey && !currentPeer))) {
    textMode = "checking";
  } else if (hasPublishedKey && peerPublicKey) {
    textMode = hasLocalPrivateKey ? "encrypted" : "needs-key";
  }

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
    if (!useFirebase || !user || !hasPublishedKey) return;
    let cancelled = false;
    let checking = false;
    async function loadPeer(uid: string) {
      if (checking) return;
      checking = true;
      try {
        const convo = await getConversation(conversationId);
        const otherUid = convo?.participants.find((id) => id !== uid) || "";
        if (!otherUid) return;
        const key = (await getUser(otherUid))?.e2eePublicKey || "";
        if (cancelled) return;
        setPeer({ scope, uid: otherUid, publicKey: key });
        if (key) {
          publicKeyCacheRef.current[otherUid] = key;
          rememberPeerPublicKey(otherUid, key);
        }
      } catch {
        // Retry when the network is available again.
      } finally {
        checking = false;
      }
    }
    const refresh = () => {
      if (!document.hidden) void loadPeer(user.uid);
    };
    void loadPeer(user.uid);
    const timer = window.setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [useFirebase, user, conversationId, scope, hasPublishedKey, rememberPeerPublicKey]);

  useEffect(() => {
    if (authLoading && isFirebaseConfigured && !isDemoMode) {
      return;
    }

    if (useMockData) {
      const seeded = mockDirectMessages[conversationId] || [];
      const cached = readDemoMessages(conversationId);
      const seen = new Set(seeded.map((message) => message.id));
      setSnapshot({ scope, messages: [...seeded, ...cached.filter((message) => !seen.has(message.id))] });
      return;
    }

    if (!user || !canOpenMessages) {
      setSnapshot(user ? null : { scope, messages: [] });
      return;
    }

    let cancelled = false;
    let revision = 0;
    let displayedRevision = 0;
    const unsub = subscribeMessages(conversationId, async (incoming) => {
      const currentRevision = ++revision;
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
          if (!msg.encrypted) return msg;
          if (!hasLocalPrivateKey) {
            return { ...msg, content: "Encrypted message · key needed on this device", decryptError: true };
          }
          if (!msg.ciphertext || !msg.iv) {
            return { ...msg, content: "Unable to decrypt message", decryptError: true };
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
            const fetchedPeerKey = await readPublicKeyForUser(msg.senderId).catch(() => null);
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
      if (!cancelled && currentRevision > displayedRevision) {
        displayedRevision = currentRevision;
        setSnapshot({ scope, messages: decrypted });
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
    scope,
    user,
    peerId,
    peerPublicKey,
    canOpenMessages,
    hasLocalPrivateKey,
    getKnownPeerPublicKeys,
    rememberPeerPublicKey,
    readPublicKeyForUser,
  ]);

  const sendMsg = useCallback(
    async (input: SendMessageInput) => {
      const payload = typeof input === "string" ? { content: input } : input;
      const rawContent = (payload.content || "").trim();
      const attachmentUrl = payload.attachmentUrl || "";
      const attachmentType = payload.attachmentType;
      if (!rawContent && !attachmentUrl) return;

      if (useMockData) {
        const newMsg: DirectMessage = {
          id: `local_${Date.now()}`,
          conversationId,
          senderId: user?.uid || "1",
          content: rawContent,
          attachmentUrl: attachmentUrl || undefined,
          attachmentType: attachmentType || undefined,
          timestamp: new Date(),
        };
        setSnapshot((previous) => {
          const next = [...(previous?.scope === scope ? previous.messages : []), newMsg];
          writeDemoMessages(conversationId, next);
          return { scope, messages: next };
        });
        return;
      }

      if (!user || !canOpenMessages || !await verifyAccess()) throw new Error("Unlock your messages first.");
      if (rawContent && textMode === "checking") throw new Error("Checking this conversation’s encryption.");

      // A peer can enroll while a draft is open. Check before transmitting standard text.
      let recipientKey = hasPublishedKey ? peerPublicKey : "";
      if (rawContent && hasPublishedKey && !recipientKey) {
        recipientKey = (await getUser(peerId))?.e2eePublicKey || "";
        if (recipientKey) setPeer({ scope, uid: peerId, publicKey: recipientKey });
      }
      if (rawContent && recipientKey && !hasLocalPrivateKey) throw new Error("Restore your message key to send encrypted text.");
      const encryptedPayload = rawContent && recipientKey
        ? { ...(await encryptForPeer(user.uid, recipientKey, rawContent)), recipientPublicKey: recipientKey }
        : undefined;

      await firestoreSendMessage(conversationId, user.uid, {
        content: encryptedPayload ? "" : rawContent,
        encryptedPayload,
        attachmentUrl: attachmentUrl || undefined,
        attachmentType,
      });
    },
    [
      useMockData,
      user,
      conversationId,
      peerPublicKey,
      canOpenMessages,
      verifyAccess,
      hasPublishedKey,
      hasLocalPrivateKey,
      peerId,
      scope,
      textMode,
    ]
  );

  return {
    messages: snapshot?.scope === scope && (!useFirebase || canOpenMessages) ? snapshot.messages : [],
    loading: snapshot?.scope !== scope,
    sendMessage: sendMsg,
    textMode,
    encryption,
  };
}
