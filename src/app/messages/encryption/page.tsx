"use client";

import { MessageAccessPanel } from "@/components/messages/MessageAccessPanel";
import { useAuth } from "@/contexts/AuthContext";
import { useMessageEncryption } from "@/hooks/useMessageEncryption";

export default function MessageEncryptionPage() {
  const { user, isDemoMode, loading } = useAuth();
  const encryption = useMessageEncryption(isDemoMode ? null : user, "pin-settings");
  const status = loading ? "loading" : encryption.status;

  return <MessageAccessPanel key={`${user?.uid}:${status}`} {...encryption} status={status} managePin />;
}
