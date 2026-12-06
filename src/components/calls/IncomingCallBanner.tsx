"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useConversations } from "@/hooks/useMessages";
import { endCall, subscribeIncomingCalls } from "@/lib/firestore";
import type { CallSession } from "@/types";
import { PhoneIncoming, PhoneOff, Phone } from "lucide-react";

export function IncomingCallBanner() {
  const { user, isDemoMode, isFirebaseConfigured } = useAuth();
  const { conversations, loading: conversationsLoading } = useConversations();
  const [incomingCall, setIncomingCall] = useState<CallSession | null>(null);
  const [dismissedCallId, setDismissedCallId] = useState<string>("");
  const [decliningCallId, setDecliningCallId] = useState<string | null>(null);
  const notifiedCallRef = useRef<string>("");
  const router = useRouter();
  const pathname = usePathname();

  const userId = user?.uid;
  const useFirebase = isFirebaseConfigured && !isDemoMode && !!user;

  useEffect(() => {
    if (!useFirebase || !userId) {
      return;
    }
    const unsub = subscribeIncomingCalls(userId, (calls) => {
      setIncomingCall(calls[0] || null);
    }, { intervalMs: 8000 });
    return () => unsub();
  }, [useFirebase, userId]);

  const callerConversation = incomingCall
    ? conversations.find((c) => c.id === incomingCall.conversationId)
    : null;
  const callerName = callerConversation?.participantName || (conversationsLoading ? "Loading..." : "someone");
  const incomingCallId = incomingCall?.id;
  const incomingCallType = incomingCall?.type;
  const incomingConversationId = incomingCall?.conversationId;

  useEffect(() => {
    if (!incomingCallId || !incomingConversationId) return;
    if (notifiedCallRef.current === incomingCallId) return;
    notifiedCallRef.current = incomingCallId;

    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (document.visibilityState === "visible") return;

    const showNotification = () => {
      const notification = new Notification(
        `Incoming ${incomingCallType === "video" ? "video" : "voice"} call`,
        { body: `From ${callerName}` }
      );
      notification.onclick = () => {
        window.focus();
        router.push(`/messages/${incomingConversationId}`);
      };
    };

    if (Notification.permission === "granted") {
      showNotification();
      return;
    }
    if (Notification.permission === "default") {
      Notification.requestPermission()
        .then((permission) => {
          if (permission === "granted") {
            showNotification();
          }
        })
        .catch(() => {});
    }
  }, [incomingCallId, incomingCallType, incomingConversationId, callerName, router]);

  if (!incomingCall || !user) return null;
  if (dismissedCallId === incomingCall.id) return null;
  if (pathname === `/messages/${incomingCall.conversationId}`) return null;

  return (
    <div className="fixed top-20 right-4 left-4 md:left-auto md:w-[360px] z-[60] rounded-2xl border border-primary/20 bg-surface shadow-float p-3 animate-fade-in">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
          <PhoneIncoming className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[13px] font-semibold text-text-primary">
            Incoming {incomingCall.type === "video" ? "video" : "voice"} call
          </div>
          <div className="text-[11px] text-text-muted mt-0.5 truncate">{callerName}</div>
          <div className="flex items-center gap-2 mt-2.5">
            <button
              onClick={async () => {
                if (decliningCallId) return;
                setDecliningCallId(incomingCall.id);
                try {
                  await endCall(incomingCall.id, user.uid, "declined");
                } catch {
                  // Keep the banner visible so a transient network error can
                  // be retried instead of silently dropping the call.
                  return;
                } finally {
                  setDecliningCallId(null);
                }
                setDismissedCallId(incomingCall.id);
              }}
              disabled={decliningCallId === incomingCall.id}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border-none bg-surface-hover text-[11px] text-text-secondary hover:bg-danger/10 hover:text-danger disabled:opacity-60 transition-colors"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              Decline
            </button>
            <button
              onClick={() => router.push(`/messages/${incomingCall.conversationId}`)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-primary text-white text-[11px] hover:bg-primary-hover transition-colors"
            >
              <Phone className="w-3.5 h-3.5" />
              Open
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
