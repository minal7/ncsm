"use client";

import { useState } from "react";
import Link from "next/link";
import { useConversations } from "@/hooks/useMessages";
import { NewMessageModal } from "@/components/messages/NewMessageModal";
import { MessageCircle, Search, Edit, Circle, Loader2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

export default function MessagesPage() {
  const { conversations, loading } = useConversations({ intervalMs: 2500 });
  const [searchQuery, setSearchQuery] = useState("");
  const [showNewMessage, setShowNewMessage] = useState(false);

  const filtered = conversations.filter((c) =>
    searchQuery
      ? c.participantName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.lastMessage.toLowerCase().includes(searchQuery.toLowerCase())
      : true
  );
  const totalUnread = conversations.reduce((sum, c) => sum + c.unread, 0);

  return (
    <div className="max-w-2xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-secondary/10 rounded-xl">
            <MessageCircle className="w-6 h-6 text-secondary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-text-primary">Messages</h1>
            <p className="text-sm text-text-muted">
              {loading ? "Loading conversations..." : totalUnread > 0 ? `${totalUnread} unread` : "All caught up"}
            </p>
          </div>
        </div>
        <button onClick={() => setShowNewMessage(true)} className="p-2.5 bg-primary text-white rounded-xl hover:bg-primary-hover transition-colors">
          <Edit className="w-5 h-5" />
        </button>
      </div>
      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
        <input type="text" placeholder="Search conversations..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-10 pr-4 py-2.5 bg-surface border border-border rounded-xl text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all" />
      </div>
      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 text-primary animate-spin" /></div>
      ) : (
        <div className="bg-surface border border-border rounded-2xl overflow-hidden divide-y divide-border">
          {filtered.length > 0 ? filtered.map((conv) => (
            <Link key={conv.id} href={`/messages/${conv.id}`}
              className={`flex items-center gap-3 p-4 hover:bg-surface-hover transition-colors ${conv.unread > 0 ? "bg-primary/5" : ""}`}>
              <div className="relative shrink-0">
                <img src={conv.participantPhoto} alt={conv.participantName} className="w-12 h-12 rounded-full object-cover" />
                {conv.unread > 0 && (
                  <div className="absolute -top-0.5 -right-0.5 w-5 h-5 bg-primary rounded-full flex items-center justify-center">
                    <span className="text-[10px] font-bold text-white">{conv.unread}</span>
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <h3 className={`text-sm truncate ${conv.unread > 0 ? "font-bold text-text-primary" : "font-medium text-text-primary"}`}>{conv.participantName}</h3>
                  <span className="text-[10px] text-text-muted shrink-0 ml-2">{formatDistanceToNow(conv.lastMessageTime, { addSuffix: true })}</span>
                </div>
                <p className={`text-xs mt-0.5 truncate ${conv.unread > 0 ? "text-text-secondary font-medium" : "text-text-muted"}`}>{conv.lastMessage}</p>
              </div>
              {conv.unread > 0 && <Circle className="w-2.5 h-2.5 fill-primary text-primary shrink-0" />}
            </Link>
          )) : (
            <div className="text-center py-12">
              <MessageCircle className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
              <p className="text-text-muted text-sm">No conversations found</p>
            </div>
          )}
        </div>
      )}
      <NewMessageModal isOpen={showNewMessage} onClose={() => setShowNewMessage(false)} />
    </div>
  );
}
