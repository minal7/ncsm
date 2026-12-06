"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { useConversations } from "@/hooks/useMessages";
import { NewMessageModal } from "@/components/messages/NewMessageModal";
import { Avatar } from "@/components/layout/Avatar";
import { PageHeading } from "@/components/layout/PageHeading";
import { MessageCircle, Search, Edit, Circle, Loader2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

export default function MessagesPage() {
  const { user, isDemoMode } = useAuth();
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
      <PageHeading
        title="Messages"
        description={loading ? "Loading conversations…" : totalUnread > 0 ? `${totalUnread} unread` : undefined}
        actions={<>
          {user && !isDemoMode && <Link href="/messages/encryption" className="action-secondary px-3.5 text-sm">PIN encryption</Link>}
          <button type="button" onClick={() => setShowNewMessage(true)} className="action-primary px-3.5 text-sm"><Edit className="size-4" aria-hidden="true" /> New message</button>
        </>}
      />
      <div className="relative mb-5">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
        <input type="search" aria-label="Search conversations" placeholder="Search conversations…" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full rounded-lg border border-border bg-surface py-2.5 pr-4 pl-9 text-sm text-text-primary placeholder:text-text-muted" />
      </div>
      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-5 h-5 text-text-muted animate-spin" /></div>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
          {filtered.length > 0 ? filtered.map((conv) => (
            <Link key={conv.id} href={`/messages/${conv.id}`}
              className={`flex items-center gap-3 p-4 hover:bg-surface-hover transition-colors ${conv.unread > 0 ? "bg-primary/3" : ""}`}>
              <div className="relative shrink-0">
                <Avatar src={conv.participantPhoto} name={conv.participantName} className="size-11" />
                {conv.unread > 0 && (
                  <div className="absolute -top-0.5 -right-0.5 w-5 h-5 bg-primary rounded-full flex items-center justify-center shadow-subtle">
                    <span className="text-[10px] font-semibold text-[#171513]">{conv.unread}</span>
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <h3 className={`text-[13px] truncate ${conv.unread > 0 ? "font-semibold text-text-primary" : "font-medium text-text-primary"}`}>{conv.participantName}</h3>
                  <span className="text-[10px] text-text-muted shrink-0 ml-2">{formatDistanceToNow(conv.lastMessageTime, { addSuffix: true })}</span>
                </div>
                <p className={`text-[12px] mt-0.5 truncate ${conv.unread > 0 ? "text-text-secondary font-medium" : "text-text-muted"}`}>{conv.lastMessage}</p>
              </div>
              {conv.unread > 0 && <Circle className="w-2 h-2 fill-primary text-primary shrink-0" />}
            </Link>
          )) : (
            <div className="text-center py-16">
              <MessageCircle className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-20" />
              <p className="text-text-muted text-[13px]">No conversations found</p>
            </div>
          )}
        </div>
      )}
      <NewMessageModal isOpen={showNewMessage} onClose={() => setShowNewMessage(false)} />
    </div>
  );
}
