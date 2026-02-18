"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import {
  subscribeConversations,
  subscribeMessages,
  sendMessage as firestoreSendMessage,
  getOrCreateConversation,
} from "@/lib/firestore";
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
      setLoading(true);
      return;
    }

    if (useMockData) {
      setConversations(mockConversations);
      setLoading(false);
      return;
    }

    if (!user) {
      setConversations([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsub = subscribeConversations(user.uid, (convos) => {
      setConversations(convos);
      setLoading(false);
    });
    return () => unsub();
  }, [authLoading, isFirebaseConfigured, isDemoMode, useMockData, useFirebase, user]);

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
  const { user, isDemoMode, loading: authLoading, isFirebaseConfigured } = useAuth();
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const useFirebase = isFirebaseConfigured && !isDemoMode && !!user;
  const useMockData = isDemoMode || !isFirebaseConfigured;

  useEffect(() => {
    if (authLoading && isFirebaseConfigured && !isDemoMode) {
      setLoading(true);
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

    setLoading(true);
    const unsub = subscribeMessages(conversationId, (msgs) => {
      setMessages(msgs);
      setLoading(false);
    });
    return () => unsub();
  }, [authLoading, isFirebaseConfigured, isDemoMode, useMockData, useFirebase, conversationId, user]);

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
