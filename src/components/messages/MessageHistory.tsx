"use client";

import { useEffect, useRef } from "react";
import { format, isToday, isYesterday } from "date-fns";
import { Check, CheckCheck, Lock } from "lucide-react";
import { markConversationRead } from "@/lib/firestore";
import type { DirectMessage } from "@/types";

const receiptLabels = { sent: "Sent", delivered: "Delivered", read: "Read" };

function formatMessageDate(date: Date) {
  if (isToday(date)) return format(date, "h:mm a");
  if (isYesterday(date)) return `Yesterday ${format(date, "h:mm a")}`;
  return format(date, "MMM d, h:mm a");
}

export function MessageHistory({ messages, conversationId, currentUserId, trackViews }: {
  messages: DirectMessage[];
  conversationId: string;
  currentUserId: string;
  trackViews: boolean;
}) {
  const history = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = history.current;
    if (!trackViews || !list) return;
    const unread = list.querySelectorAll<HTMLElement>("[data-unread-message]");
    if (!unread.length) return;
    const visible = new Set<HTMLElement>();
    let active = true;
    const acknowledge = () => {
      if (!active || document.hidden || !document.hasFocus()) return;
      const ids: string[] = [];
      for (const bubble of visible) {
        const photo = bubble.querySelector("img:only-child");
        if (photo instanceof HTMLImageElement && !photo.naturalWidth) continue;
        ids.push(bubble.dataset.unreadMessage!);
        observer.unobserve(bubble);
        visible.delete(bubble);
      }
      if (ids.length) {
        // Unacknowledged bubbles are observed again on the next message poll.
        void markConversationRead(conversationId, currentUserId, ids).catch(() => {});
      }
    };
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const bubble = entry.target as HTMLElement;
        if (entry.isIntersecting && entry.intersectionRect.height > 0) visible.add(bubble);
        else visible.delete(bubble);
      }
      acknowledge();
    });
    unread.forEach(bubble => observer.observe(bubble));
    list.addEventListener("load", acknowledge, true);
    window.addEventListener("focus", acknowledge);
    document.addEventListener("visibilitychange", acknowledge);
    return () => {
      active = false;
      observer.disconnect();
      visible.clear();
      list.removeEventListener("load", acknowledge, true);
      window.removeEventListener("focus", acknowledge);
      document.removeEventListener("visibilitychange", acknowledge);
    };
  }, [messages, conversationId, currentUserId, trackViews]);

  if (!messages.length) {
    return <div className="py-10 text-center text-[13px] text-text-muted">No messages yet. Start the conversation.</div>;
  }

  return (
    <div ref={history} className="space-y-3">
      {messages.map((msg, index) => {
        const isOwn = msg.senderId === currentUserId;
        const showTime = index === 0 || messages[index - 1].timestamp.getTime() + 300000 < msg.timestamp.getTime();
        const receipt = msg.receipt ?? "sent";
        const ReceiptIcon = receipt === "sent" ? Check : CheckCheck;
        return (
          <div key={msg.id}>
            {showTime && (
              <div className="my-3 text-center">
                <span className="rounded-full bg-surface-hover px-2 py-0.5 text-[10px] text-text-muted">{formatMessageDate(msg.timestamp)}</span>
              </div>
            )}
            <div className={`flex ${isOwn ? "justify-end" : "justify-start"}`}>
              <div
                data-unread-message={trackViews && !isOwn && !msg.viewed && !msg.decryptError ? msg.id : undefined}
                className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed ${isOwn ? "bg-primary text-white rounded-br-sm" : "bg-surface-hover shadow-subtle text-text-primary rounded-bl-sm"}`}>
                {msg.content && !msg.decryptError && <div>{msg.content}</div>}
                {msg.attachmentUrl && (
                  <img src={msg.attachmentUrl} alt="Message attachment"
                    className={`mt-2 max-h-64 rounded-xl border object-cover ${isOwn ? "border-white/20" : "border-border"}`} />
                )}
                {msg.decryptError && (
                  <div className={`mt-1 flex items-center gap-1 text-[11px] ${isOwn ? "text-white/70" : "text-danger/80"}`}>
                    <Lock className="size-3" aria-hidden="true" /><span>{msg.content}</span>
                  </div>
                )}
              </div>
            </div>
            {isOwn && (
              <div className={`mt-1 flex items-center justify-end gap-1 text-[11px] ${receipt === "read" ? "text-primary" : "text-text-muted"}`}>
                <ReceiptIcon className="size-3.5" aria-hidden="true" />{receiptLabels[receipt]}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
