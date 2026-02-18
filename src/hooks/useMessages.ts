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
import { ensureLocalE2EEKeyPair, encryptForPeer, decryptFromPeer } from "@/lib/e2ee";
import { mockConversations, mockDirectMessages } from "@/lib/mock-data";
import type { Conversation, DirectMessage } from "@/types";

export function useConversations() {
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
    });
    return () => unsub();
  }, [authLoading, isFirebaseConfigured, isDemoMode, useMockData, user]);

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
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [e2eeReady, setE2eeReady] = useState(false);
  const [e2eeEnabled, setE2eeEnabled] = useState(false);
  const [peerPublicKey, setPeerPublicKey] = useState<string>("");
  const useFirebase = isFirebaseConfigured && !isDemoMode && !!user;
  const useMockData = isDemoMode || !isFirebaseConfigured;
  const publicKeyCacheRef = useRef<Record<string, string>>({});

  const readPublicKeyForUser = useCallback(async (uid: string): Promise<string | null> => {
    if (publicKeyCacheRef.current[uid]) return publicKeyCacheRef.current[uid];
    const profile = await getUser(uid);
    if (!profile?.e2eePublicKey) return null;
    publicKeyCacheRef.current[uid] = profile.e2eePublicKey;
    return profile.e2eePublicKey;
  }, []);

  useEffect(() => {
    if (!useFirebase || !user) {
      setE2eeReady(false);
      setE2eeEnabled(false);
      setPeerPublicKey("");
      return;
    }
    let cancelled = false;
    const init = async () => {
      try {
        const { publicKey } = await ensureLocalE2EEKeyPair(user.uid);
        publicKeyCacheRef.current[user.uid] = publicKey;
        const me = await getUser(user.uid);
        if (!me?.e2eePublicKey || me.e2eePublicKey !== publicKey) {
          await createOrUpdateUser(user.uid, { e2eePublicKey: publicKey });
        }

        const convo = await getConversation(conversationId);
        const peerId = convo?.participants.find((id) => id !== user.uid);
        if (!peerId) {
          if (!cancelled) {
            setPeerPublicKey("");
            setE2eeEnabled(false);
          }
          return;
        }

        const peerKey = await readPublicKeyForUser(peerId);
        if (!cancelled) {
          setPeerPublicKey(peerKey || "");
          setE2eeEnabled(!!peerKey);
        }
      } catch {
        if (!cancelled) {
          setPeerPublicKey("");
          setE2eeEnabled(false);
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
  }, [useFirebase, user, conversationId, readPublicKeyForUser]);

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
      const decrypted = await Promise.all(
        incoming.map(async (msg) => {
          if (!msg.encrypted || !msg.ciphertext || !msg.iv) return msg;
          try {
            const peerKey =
              msg.senderId === user.uid
                ? msg.recipientPublicKey || peerPublicKey
                : msg.senderPublicKey || (await readPublicKeyForUser(msg.senderId)) || "";
            if (!peerKey) {
              return { ...msg, content: "Encrypted message", decryptError: true };
            }
            const content = await decryptFromPeer(user.uid, peerKey, msg.ciphertext, msg.iv);
            return { ...msg, content, decryptError: false };
          } catch {
            return { ...msg, content: "Unable to decrypt message", decryptError: true };
          }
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
    peerPublicKey,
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

      if (rawContent && e2eeEnabled && peerPublicKey) {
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
    [useFirebase, user, conversationId, e2eeEnabled, peerPublicKey]
  );

  return {
    messages,
    loading,
    sendMessage: sendMsg,
    e2eeReady,
    e2eeEnabled,
  };
}
