"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useConversations } from "@/hooks/useMessages";
import { useAuth } from "@/contexts/AuthContext";
import { getAllUsers } from "@/lib/firestore";
import { isConfigured } from "@/lib/firebase";
import { mockUsers } from "@/lib/mock-data";
import { X, Search, MessageCircle, Loader2 } from "lucide-react";
import type { User } from "@/types";

interface NewMessageModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function NewMessageModal({ isOpen, onClose }: NewMessageModalProps) {
  const router = useRouter();
  const { startConversation } = useConversations();
  const { user, isDemoMode } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersReady, setUsersReady] = useState(false);
  const useFirebase = isConfigured && !isDemoMode && !!user;
  const fallbackUsers = useMemo(
    () => mockUsers.filter((u) => u.uid !== user?.uid),
    [user?.uid]
  );

  useEffect(() => {
    if (!isOpen || !useFirebase) {
      const timeoutId = setTimeout(() => {
        setUsersLoading(false);
        setUsersReady(!useFirebase);
      }, 0);
      return () => clearTimeout(timeoutId);
    }
    let cancelled = false;
    const loadingTimeoutId = setTimeout(() => {
      if (cancelled) return;
      setUsersLoading(true);
      setUsersReady(false);
    }, 0);
    getAllUsers().then((rows) => {
      if (cancelled) return;
      setUsers(rows.filter((u) => u.uid !== user?.uid));
      setUsersLoading(false);
      setUsersReady(true);
    }).catch(() => {
      if (cancelled) return;
      setUsers(fallbackUsers);
      setUsersLoading(false);
      setUsersReady(true);
    });
    return () => {
      cancelled = true;
      clearTimeout(loadingTimeoutId);
    };
  }, [isOpen, useFirebase, user?.uid, fallbackUsers]);

  if (!isOpen) return null;

  const sourceUsers = useFirebase ? users : fallbackUsers;
  const filtered = searchQuery
    ? sourceUsers.filter((u) =>
        u.displayName.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : sourceUsers;
  const showUsersLoading = useFirebase && (!usersReady || usersLoading);

  const handleSelect = async (targetUser: User) => {
    const convId = await startConversation(targetUser.uid, targetUser.displayName, targetUser.photoURL);
    if (!convId) return;
    onClose();
    router.push(`/messages/${convId}`);
  };

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-surface shadow-float rounded-2xl w-full max-w-md max-h-[70vh] flex flex-col animate-slide-up" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border shrink-0">
          <h2 className="text-[17px] font-bold text-text-primary">New Message</h2>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-surface-hover transition-colors">
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>
        <div className="p-4 border-b border-border shrink-0">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
            <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search people..." autoFocus
              className="w-full pl-10 pr-4 py-2.5 bg-surface-hover border-none rounded-xl text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {showUsersLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="w-5 h-5 text-primary animate-spin" />
            </div>
          ) : filtered.length > 0 ? (
            <div className="divide-y divide-border">
              {filtered.map((user) => (
                <button key={user.uid} onClick={() => handleSelect(user)}
                  className="flex items-center gap-3 w-full p-4 hover:bg-surface-hover transition-colors text-left">
                  <img src={user.photoURL} alt={user.displayName} className="w-10 h-10 rounded-full object-cover" />
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-semibold text-text-primary truncate">{user.displayName}</p>
                    <p className="text-[11px] text-text-muted truncate">{user.bio}</p>
                  </div>
                  <MessageCircle className="w-4 h-4 text-text-muted shrink-0" />
                </button>
              ))}
            </div>
          ) : (
            <div className="text-center py-12">
              <Search className="w-10 h-10 text-text-muted mx-auto mb-2 opacity-30" />
              <p className="text-[13px] text-text-muted">No users found</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
