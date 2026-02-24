"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import {
  subscribeConversations,
  subscribeMessages,
  sendMessage as firestoreSendMessage,
  getOrCreateConversation,
} from "@/lib/firestore";
import { mockConversations, mockDirectMessages } from "@/lib/mock-data";
import type { Conversation, DirectMessage } from "@/types";

export function useConversations() {
  const { user, isDemoMode } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && !isDemoMode && !!user;

  useEffect(() => {
    if (!useFirebase) {
      setConversations(mockConversations);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = subscribeConversations(user!.uid, (convos) => {
      setConversations(convos);
      setLoading(false);
    });
    return () => unsub();
  }, [useFirebase, user]);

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

export function useDirectMessages(conversationId: string) {
  const { user, isDemoMode } = useAuth();
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && !isDemoMode && !!user;

  useEffect(() => {
    if (!useFirebase) {
      setMessages(mockDirectMessages[conversationId] || []);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = subscribeMessages(conversationId, (msgs) => {
      setMessages(msgs);
      setLoading(false);
    });
    return () => unsub();
  }, [useFirebase, conversationId, user]);

  const sendMsg = useCallback(
    async (content: string) => {
      if (!useFirebase || !user) {
        const newMsg: DirectMessage = {
          id: `local_${Date.now()}`,
          conversationId,
          senderId: "1",
          content,
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, newMsg]);
        return;
      }
      await firestoreSendMessage(conversationId, user.uid, content);
    },
    [useFirebase, user, conversationId]
  );

  return { messages, loading, sendMessage: sendMsg };
}
