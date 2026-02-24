"use client";

import { useState, useRef, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { useConversations, useDirectMessages } from "@/hooks/useMessages";
import { ArrowLeft, Send, Image as ImageIcon, Phone, Video } from "lucide-react";
import { format, isToday, isYesterday } from "date-fns";

export default function ConversationPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const convId = params.id as string;
  const { conversations } = useConversations();
  const conversation = conversations.find((c) => c.id === convId);
  const { messages, sendMessage } = useDirectMessages(convId);
  const [newMessage, setNewMessage] = useState("");
  const [comingSoon, setComingSoon] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const currentUserId = user?.uid || "1";

  const showComingSoon = () => {
    setComingSoon(true);
    setTimeout(() => setComingSoon(false), 2000);
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  if (!conversation) {
    return (
      <div className="text-center py-20">
        <p className="text-text-muted">Conversation not found</p>
        <button onClick={() => router.push("/messages")} className="mt-4 px-4 py-2 bg-primary text-white rounded-xl text-sm">Back to Messages</button>
      </div>
    );
  }

  const handleSend = async () => {
    if (!newMessage.trim()) return;
    await sendMessage(newMessage.trim());
    setNewMessage("");
  };

  const formatMessageDate = (date: Date) => {
    if (isToday(date)) return format(date, "h:mm a");
    if (isYesterday(date)) return `Yesterday ${format(date, "h:mm a")}`;
    return format(date, "MMM d, h:mm a");
  };

  return (
    <div className="max-w-2xl mx-auto flex flex-col h-[calc(100vh-180px)] md:h-[calc(100vh-120px)]">
      <div className="flex items-center gap-3 pb-4 border-b border-border shrink-0">
        <button onClick={() => router.push("/messages")} className="p-1.5 rounded-lg hover:bg-surface-hover transition-colors">
          <ArrowLeft className="w-5 h-5 text-text-muted" />
        </button>
        <Link href={`/user/${conversation.participantId}`} className="flex items-center gap-3 flex-1 min-w-0 hover:opacity-80 transition-opacity">
          <img src={conversation.participantPhoto} alt={conversation.participantName} className="w-10 h-10 rounded-full object-cover ring-2 ring-border" />
          <div className="min-w-0">
            <h2 className="font-semibold text-sm text-text-primary truncate">{conversation.participantName}</h2>
            <p className="text-xs text-success">Online</p>
          </div>
        </Link>
        <div className="flex items-center gap-1">
          <button onClick={showComingSoon} className="p-2 rounded-lg hover:bg-surface-hover transition-colors" title="Coming soon"><Phone className="w-4 h-4 text-text-muted" /></button>
          <button onClick={showComingSoon} className="p-2 rounded-lg hover:bg-surface-hover transition-colors" title="Coming soon"><Video className="w-4 h-4 text-text-muted" /></button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto py-4 space-y-3 pr-1">
        {messages.map((msg, index) => {
          const isOwn = msg.senderId === currentUserId;
          const showTime = index === 0 || (messages[index - 1].timestamp.getTime() + 300000 < msg.timestamp.getTime());
          return (
            <div key={msg.id}>
              {showTime && (
                <div className="text-center my-3">
                  <span className="text-[10px] text-text-muted bg-surface-hover px-2 py-0.5 rounded-full">{formatMessageDate(msg.timestamp)}</span>
                </div>
              )}
              <div className={`flex ${isOwn ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[75%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${isOwn ? "bg-primary text-white rounded-br-sm" : "bg-surface-hover border border-border text-text-primary rounded-bl-sm"}`}>
                  {msg.content}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>
      {comingSoon && (
        <div className="text-center py-1">
          <span className="text-xs text-text-muted bg-surface-hover px-3 py-1 rounded-full">Coming soon</span>
        </div>
      )}
      <div className="shrink-0 pt-3 border-t border-border">
        <div className="flex items-end gap-2 bg-surface border border-border rounded-2xl p-2">
          <button onClick={showComingSoon} className="p-2 rounded-xl hover:bg-surface-hover text-text-muted hover:text-primary transition-colors shrink-0" title="Coming soon"><ImageIcon className="w-5 h-5" /></button>
          <textarea value={newMessage} onChange={(e) => setNewMessage(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
            placeholder="Type a message..." className="flex-1 bg-transparent text-sm text-text-primary placeholder:text-text-muted resize-none focus:outline-none min-h-[24px] max-h-[100px]" rows={1} />
          <button onClick={handleSend} disabled={!newMessage.trim()} className="p-2 bg-primary text-white rounded-xl hover:bg-primary-hover disabled:opacity-40 transition-all shrink-0">
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
