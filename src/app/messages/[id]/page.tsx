"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { useConversations, useDirectMessages } from "@/hooks/useMessages";
import { useImageUpload } from "@/hooks/useImageUpload";
import {
  addCallCandidate,
  answerCall,
  createCallOffer,
  endCall,
  subscribeCall,
  subscribeCallCandidates,
  subscribeIncomingCalls,
} from "@/lib/firestore";
import type { CallSession } from "@/types";
import { ArrowLeft, Send, Image as ImageIcon, Phone, Video, PhoneOff, Lock, Loader2 } from "lucide-react";
import { format, isToday, isYesterday } from "date-fns";

const DEFAULT_STUN_SERVERS = [
  "stun:stun.l.google.com:19302",
  "stun:stun1.l.google.com:19302",
];

function parseIceUrls(raw: string | undefined, fallback: string[] = []): string[] {
  const value = (raw || "").trim();
  if (!value) return fallback;
  return value.split(",").map((s) => s.trim()).filter(Boolean);
}

const stunUrls = parseIceUrls(process.env.NEXT_PUBLIC_WEBRTC_STUN_URLS, DEFAULT_STUN_SERVERS);

function validateSdp(desc: RTCSessionDescriptionInit | undefined | null): RTCSessionDescriptionInit {
  if (!desc || typeof desc.sdp !== "string" || !desc.type) {
    throw new Error("Invalid SDP: missing required fields.");
  }
  if (desc.type !== "offer" && desc.type !== "answer") {
    throw new Error("Invalid SDP type.");
  }
  if (desc.sdp.length > 100_000) {
    throw new Error("SDP payload too large.");
  }
  if (!desc.sdp.startsWith("v=")) {
    throw new Error("Invalid SDP format.");
  }
  return desc;
}

// TURN credentials are fetched from the server-side API to avoid exposing
// secrets in the client bundle. See /api/turn-credentials.
async function fetchRtcConfig(token?: string): Promise<RTCConfiguration> {
  const baseServers: RTCIceServer[] = stunUrls.length > 0 ? [{ urls: stunUrls }] : [];
  try {
    const headers: Record<string, string> = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch("/api/turn-credentials", { headers });
    if (res.ok) {
      const data = await res.json();
      const turnServers: RTCIceServer[] = Array.isArray(data.iceServers) ? data.iceServers : [];
      return { iceServers: [...baseServers, ...turnServers] };
    }
  } catch {
    // Fall back to STUN-only if TURN credential fetch fails
  }
  return { iceServers: baseServers };
}

function waitForIceGatheringComplete(pc: RTCPeerConnection, timeoutMs = 4000): Promise<void> {
  if (pc.iceGatheringState === "complete") {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      pc.removeEventListener("icegatheringstatechange", onChange);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === "complete") {
        finish();
      }
    };
    pc.addEventListener("icegatheringstatechange", onChange);
    window.setTimeout(finish, timeoutMs);
  });
}

function getCallErrorMessage(err: unknown, mode: "start" | "answer"): string {
  if (err instanceof Error) {
    const message = err.message || "";
    if (/insufficient permissions|permission-denied/i.test(message)) {
      return `${mode === "start" ? "Unable to start" : "Unable to answer"} call: call signaling is not permitted. Deploy Firestore rules and try again.`;
    }
  }
  if (err instanceof DOMException) {
    if (err.name === "NotAllowedError") {
      return "Microphone/camera access is blocked. Allow permissions in your browser settings and try again.";
    }
    if (err.name === "NotFoundError") {
      return "No microphone/camera device was found.";
    }
    if (err.name === "NotReadableError") {
      return "Microphone/camera is already in use by another app.";
    }
    return `${mode === "start" ? "Unable to start" : "Unable to answer"} call: ${err.message}`;
  }
  if (err instanceof Error && err.message) {
    return `${mode === "start" ? "Unable to start" : "Unable to answer"} call: ${err.message}`;
  }
  return mode === "start"
    ? "Unable to start call. Please check camera/microphone permissions."
    : "Unable to answer call.";
}

async function attachStreamToElement(
  element: HTMLMediaElement | null,
  stream: MediaStream | null,
  muted: boolean
) : Promise<boolean> {
  if (!element) return false;
  element.srcObject = stream;
  element.muted = muted;
  if (!stream) return true;
  try {
    await element.play();
    return true;
  } catch {
    // Some mobile browsers delay autoplay; keep stream attached and retry on user gesture.
    return false;
  }
}

export default function ConversationPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const convId = params.id as string;
  const { conversations, loading: conversationsLoading } = useConversations({ intervalMs: 2500 });
  const conversation = conversations.find((c) => c.id === convId);
  const {
    messages,
    loading: messagesLoading,
    sendMessage,
    unlockEncryptedMessages,
    setupEncryptedBackup,
    e2eeReady,
    e2eeEnabled,
    e2eeActionRequired,
  } = useDirectMessages(convId);
  const { upload, uploading } = useImageUpload();
  const [newMessage, setNewMessage] = useState("");
  const [sendingImage, setSendingImage] = useState(false);
  const [activeCall, setActiveCall] = useState<CallSession | null>(null);
  const [incomingCall, setIncomingCall] = useState<CallSession | null>(null);
  const [callError, setCallError] = useState<string>("");
  const [composerError, setComposerError] = useState("");
  const [e2eePassphrase, setE2eePassphrase] = useState("");
  const [e2eeActionBusy, setE2eeActionBusy] = useState(false);
  const [e2eeActionError, setE2eeActionError] = useState("");
  const [needsPlaybackGesture, setNeedsPlaybackGesture] = useState(false);
  const [isCallConnecting, setIsCallConnecting] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const callDocUnsubRef = useRef<(() => void) | null>(null);
  const remoteCandidatesUnsubRef = useRef<(() => void) | null>(null);
  const currentUserId = user?.uid || "1";

  const clearCallSubscriptions = useCallback(() => {
    if (callDocUnsubRef.current) {
      callDocUnsubRef.current();
      callDocUnsubRef.current = null;
    }
    if (remoteCandidatesUnsubRef.current) {
      remoteCandidatesUnsubRef.current();
      remoteCandidatesUnsubRef.current = null;
    }
  }, []);

  const cleanupCall = useCallback(() => {
    clearCallSubscriptions();
    if (pcRef.current) {
      pcRef.current.ontrack = null;
      pcRef.current.onicecandidate = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((track) => track.stop());
      remoteStreamRef.current = null;
    }
    setLocalStream(null);
    setRemoteStream(null);
    setActiveCall(null);
    setIncomingCall(null);
    setIsCallConnecting(false);
    setNeedsPlaybackGesture(false);
  }, [clearCallSubscriptions]);

  useEffect(() => {
    return () => cleanupCall();
  }, [cleanupCall]);

  useEffect(() => {
    if (activeCall?.type !== "video") {
      attachStreamToElement(localVideoRef.current, null, true).catch(() => {});
      return;
    }
    attachStreamToElement(localVideoRef.current, localStream, true).catch(() => {});
  }, [localStream, activeCall?.id, activeCall?.type]);

  useEffect(() => {
    if (activeCall?.type === "video") {
      Promise.all([
        attachStreamToElement(remoteAudioRef.current, remoteStream, false),
        attachStreamToElement(remoteVideoRef.current, remoteStream, true),
      ])
        .then(([audioOk, videoOk]) => setNeedsPlaybackGesture(!(audioOk && videoOk)))
        .catch(() => setNeedsPlaybackGesture(true));
      return;
    }
    attachStreamToElement(remoteVideoRef.current, null, true).catch(() => {});
    attachStreamToElement(remoteAudioRef.current, remoteStream, false)
      .then((ok) => setNeedsPlaybackGesture(!ok))
      .catch(() => setNeedsPlaybackGesture(true));
  }, [remoteStream, activeCall?.type]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    setE2eeActionError("");
    if (!e2eeActionRequired) {
      setE2eePassphrase("");
    }
  }, [e2eeActionRequired]);

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeIncomingCalls(user.uid, (calls) => {
      const next = calls.find((c) => c.conversationId === convId) || null;
      setIncomingCall((prev) => {
        if (prev && prev.id === next?.id) return next;
        return next;
      });
    }, { intervalMs: 1500 });
    return () => unsub();
  }, [user, convId]);

  const watchCall = useCallback((callId: string) => {
    if (callDocUnsubRef.current) callDocUnsubRef.current();
    callDocUnsubRef.current = subscribeCall(callId, async (call) => {
      if (!call) return;
      setActiveCall(call);
      if (call.answer && pcRef.current && !pcRef.current.currentRemoteDescription) {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(validateSdp(call.answer)));
        setIsCallConnecting(false);
      }
      if (call.status === "ended" || call.status === "declined") {
        cleanupCall();
      }
    });
  }, [cleanupCall]);

  const createPeerConnection = useCallback(
    async (
      stream: MediaStream,
      onLocalCandidate: (candidate: RTCIceCandidateInit) => void
    ) => {
      const token = user ? await user.getIdToken() : undefined;
      const rtcConfig = await fetchRtcConfig(token);
      const pc = new RTCPeerConnection(rtcConfig);
      remoteStreamRef.current = new MediaStream();
      setRemoteStream(remoteStreamRef.current);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      pc.ontrack = (event) => {
        const activeRemote = remoteStreamRef.current ?? new MediaStream();
        remoteStreamRef.current = activeRemote;
        const incomingStream = event.streams[0];
        if (incomingStream) {
          incomingStream.getTracks().forEach((track) => {
            if (!activeRemote.getTracks().some((existing) => existing.id === track.id)) {
              activeRemote.addTrack(track);
            }
          });
        }
        if (!activeRemote.getTracks().some((track) => track.id === event.track.id)) {
          activeRemote.addTrack(event.track);
        }
        setRemoteStream(new MediaStream(activeRemote.getTracks()));
      };
      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        onLocalCandidate(event.candidate.toJSON());
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed" || pc.connectionState === "closed") {
          cleanupCall();
        }
      };
      pcRef.current = pc;
      localStreamRef.current = stream;
      setLocalStream(stream);
      return pc;
    },
    [cleanupCall, user]
  );

  const startCall = useCallback(
    async (type: "audio" | "video") => {
      if (!user || !conversation || isCallConnecting) return;
      setCallError("");
      setIsCallConnecting(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: type === "video",
        });

        let callId = "";
        const queuedCandidates: RTCIceCandidateInit[] = [];
        const pc = await createPeerConnection(stream, (candidate) => {
          if (!callId) {
            queuedCandidates.push(candidate);
            return;
          }
          addCallCandidate(callId, "caller", candidate).catch(() => {});
        });

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await waitForIceGatheringComplete(pc);
        const finalOffer = pc.localDescription;
        if (!finalOffer) {
          throw new Error("Unable to gather network candidates for the call offer.");
        }

        callId = await createCallOffer({
          conversationId: convId,
          callerId: user.uid,
          calleeId: conversation.participantId,
          type,
          offer: finalOffer,
        });

        if (queuedCandidates.length > 0) {
          await Promise.all(
            queuedCandidates.map((candidate) =>
              addCallCandidate(callId, "caller", candidate).catch(() => {})
            )
          );
        }

        if (remoteCandidatesUnsubRef.current) remoteCandidatesUnsubRef.current();
        remoteCandidatesUnsubRef.current = subscribeCallCandidates(callId, "callee", (candidate) => {
          if (!pcRef.current) return;
          pcRef.current.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
        });

        watchCall(callId);
        setActiveCall({
          id: callId,
          conversationId: convId,
          callerId: user.uid,
          calleeId: conversation.participantId,
          type,
          status: "ringing",
          offer: finalOffer,
          createdAt: new Date(),
        });
      } catch (err) {
        setCallError(getCallErrorMessage(err, "start"));
        cleanupCall();
      } finally {
        setIsCallConnecting(false);
      }
    },
    [user, conversation, isCallConnecting, convId, createPeerConnection, watchCall, cleanupCall]
  );

  const acceptIncomingCall = useCallback(async () => {
    if (!incomingCall || !user) return;
    if (!incomingCall.offer) return;
    setCallError("");
    setIsCallConnecting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: incomingCall.type === "video",
      });
      const pc = await createPeerConnection(stream, (candidate) => {
        addCallCandidate(incomingCall.id, "callee", candidate).catch(() => {});
      });
      await pc.setRemoteDescription(new RTCSessionDescription(validateSdp(incomingCall.offer)));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitForIceGatheringComplete(pc);
      const finalAnswer = pc.localDescription;
      if (!finalAnswer) {
        throw new Error("Unable to gather network candidates for the call answer.");
      }
      await answerCall(incomingCall.id, finalAnswer);

      if (remoteCandidatesUnsubRef.current) remoteCandidatesUnsubRef.current();
      remoteCandidatesUnsubRef.current = subscribeCallCandidates(incomingCall.id, "caller", (candidate) => {
        if (!pcRef.current) return;
        pcRef.current.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      });

      watchCall(incomingCall.id);
      setActiveCall({ ...incomingCall, status: "active", answer: finalAnswer });
      setIncomingCall(null);
    } catch (err) {
      setCallError(getCallErrorMessage(err, "answer"));
      cleanupCall();
    } finally {
      setIsCallConnecting(false);
    }
  }, [incomingCall, user, createPeerConnection, watchCall, cleanupCall]);

  const declineIncomingCall = useCallback(async () => {
    if (!incomingCall || !user) return;
    await endCall(incomingCall.id, user.uid, "declined").catch(() => {});
    setIncomingCall(null);
  }, [incomingCall, user]);

  const hangupCall = useCallback(async () => {
    if (activeCall && user) {
      await endCall(activeCall.id, user.uid, "ended").catch(() => {});
    }
    cleanupCall();
  }, [activeCall, user, cleanupCall]);

  const resumeCallPlayback = useCallback(async () => {
    setNeedsPlaybackGesture(false);
    try {
      if (activeCall?.type === "video") {
        await Promise.all([
          remoteVideoRef.current?.play(),
          remoteAudioRef.current?.play(),
        ]);
      } else {
        await remoteAudioRef.current?.play();
      }
    } catch {
      setNeedsPlaybackGesture(true);
    }
  }, [activeCall?.type]);

  if (conversationsLoading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="w-6 h-6 text-primary animate-spin" />
      </div>
    );
  }

  if (!conversation) {
    return (
      <div className="text-center py-20">
        <p className="text-text-muted">Conversation not found</p>
        <button onClick={() => router.push("/messages")} className="mt-4 px-4 py-2 bg-primary text-white rounded-full text-[13px]">
          Back to Messages
        </button>
      </div>
    );
  }

  const handleSend = async () => {
    if (!newMessage.trim()) return;
    setComposerError("");
    try {
      await sendMessage(newMessage.trim());
      setNewMessage("");
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : "Unable to send message.");
    }
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSendingImage(true);
    setComposerError("");
    try {
      const url = await upload(file, `messages/${user?.uid || "anon"}`);
      await sendMessage({ attachmentUrl: url, attachmentType: "image" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to upload image.";
      setComposerError(message);
    } finally {
      setSendingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const formatMessageDate = (date: Date) => {
    if (isToday(date)) return format(date, "h:mm a");
    if (isYesterday(date)) return `Yesterday ${format(date, "h:mm a")}`;
    return format(date, "MMM d, h:mm a");
  };

  const callStatusText = activeCall
    ? activeCall.status === "ringing"
      ? "Calling..."
      : activeCall.status === "active"
      ? "In call"
      : "Call ended"
    : "";

  const e2eeStatusText = !e2eeReady
    ? "Initializing encryption..."
    : e2eeEnabled
    ? "End-to-end encrypted"
    : e2eeActionRequired === "unlock"
    ? "Unlock encrypted history"
    : e2eeActionRequired === "setup-backup"
    ? "Backup passphrase required"
    : e2eeActionRequired === "missing-key"
    ? "Private key missing on this device"
    : "Encryption unavailable";

  const handleE2EEAction = async () => {
    if (!e2eeActionRequired) return;
    if (e2eePassphrase.length < 8) {
      setE2eeActionError("Passphrase must be at least 8 characters.");
      return;
    }

    setE2eeActionBusy(true);
    setE2eeActionError("");
    try {
      if (e2eeActionRequired === "unlock") {
        await unlockEncryptedMessages(e2eePassphrase);
      } else {
        await setupEncryptedBackup(e2eePassphrase);
      }
      setE2eePassphrase("");
    } catch (err) {
      setE2eeActionError(err instanceof Error ? err.message : "Unable to update encryption keys.");
    } finally {
      setE2eeActionBusy(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto flex flex-col h-[calc(100vh-180px)] md:h-[calc(100vh-120px)]">
      <div className="flex items-center gap-3 pb-4 border-b border-border/50 shrink-0">
        <button onClick={() => router.push("/messages")} className="p-1.5 rounded-lg hover:bg-surface-hover transition-colors">
          <ArrowLeft className="w-5 h-5 text-text-muted" />
        </button>
        <Link href={`/user/${conversation.participantId}`} className="flex items-center gap-3 flex-1 min-w-0 hover:opacity-80 transition-opacity">
          <img src={conversation.participantPhoto} alt={conversation.participantName} className="w-10 h-10 rounded-full object-cover ring-2 ring-border" />
          <div className="min-w-0">
            <h2 className="font-semibold text-[13px] text-text-primary truncate">{conversation.participantName}</h2>
            <div className="text-[11px] flex items-center gap-1 text-text-muted">
              <Lock className="w-3 h-3" />
              {e2eeStatusText}
            </div>
          </div>
        </Link>
        <div className="flex items-center gap-1">
          <button
            onClick={() => startCall("audio")}
            disabled={isCallConnecting || !!activeCall}
            className="p-2 rounded-lg hover:bg-surface-hover disabled:opacity-50 transition-colors"
            title="Start voice call"
          >
            <Phone className="w-4 h-4 text-text-muted" />
          </button>
          <button
            onClick={() => startCall("video")}
            disabled={isCallConnecting || !!activeCall}
            className="p-2 rounded-lg hover:bg-surface-hover disabled:opacity-50 transition-colors"
            title="Start video call"
          >
            <Video className="w-4 h-4 text-text-muted" />
          </button>
        </div>
      </div>

      {e2eeActionRequired && (
        <div className="my-3 p-3 rounded-xl shadow-subtle bg-surface-hover">
          <div className="text-[11px] text-text-primary">
            {e2eeActionRequired === "unlock"
              ? "Enter your encryption passphrase to unlock older messages on this device."
              : e2eeActionRequired === "setup-backup"
              ? "Set an encryption passphrase so you can restore message history on other devices."
              : "This device cannot access your previous encryption key. Set a new passphrase to generate a new key pair (older encrypted messages will remain unreadable on this device)."}
          </div>
          <div className="mt-2 flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              value={e2eePassphrase}
              onChange={(e) => setE2eePassphrase(e.target.value)}
              placeholder="Encryption passphrase (min 8 chars)"
              className="flex-1 px-3 py-2 rounded-lg border-none shadow-subtle bg-surface text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <button
              onClick={handleE2EEAction}
              disabled={e2eeActionBusy}
              className="px-3 py-2 rounded-full text-[11px] bg-primary text-white disabled:opacity-60"
            >
              {e2eeActionBusy
                ? "Working..."
                : e2eeActionRequired === "unlock"
                ? "Unlock"
                : e2eeActionRequired === "setup-backup"
                ? "Save Backup"
                : "Generate New Key"}
            </button>
          </div>
          {e2eeActionError && (
            <div className="mt-2 text-[11px] text-danger">{e2eeActionError}</div>
          )}
        </div>
      )}

      {incomingCall && !activeCall && (
        <div className="my-3 px-4 py-3 rounded-xl border border-primary/30 bg-primary/10 flex items-center justify-between gap-3">
          <div className="text-[13px] text-text-primary">
            Incoming {incomingCall.type === "video" ? "video" : "voice"} call from {conversation.participantName}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={declineIncomingCall} className="px-3 py-1.5 text-[11px] rounded-full bg-surface-hover shadow-subtle text-text-secondary">
              Decline
            </button>
            <button onClick={acceptIncomingCall} className="px-3 py-1.5 text-[11px] rounded-full bg-primary text-white">
              Accept
            </button>
          </div>
        </div>
      )}

      {activeCall && (
        <div className="my-3 p-3 rounded-2xl bg-surface shadow-subtle">
          <div className="flex items-center justify-between mb-2">
            <div className="text-[13px] font-medium text-text-primary">
              {activeCall.type === "video" ? "Video Call" : "Voice Call"} • {callStatusText}
            </div>
            <button onClick={hangupCall} className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] rounded-full bg-danger text-white">
              <PhoneOff className="w-3.5 h-3.5" /> End
            </button>
          </div>
          {activeCall.type === "video" ? (
            <div className="relative rounded-xl overflow-hidden shadow-subtle bg-black/80">
              <video ref={remoteVideoRef} autoPlay playsInline className="w-full aspect-video object-cover" />
              <div className="absolute bottom-3 right-3 w-28 sm:w-32 rounded-lg overflow-hidden border border-white/30 bg-black/80 shadow-lg">
                <video ref={localVideoRef} autoPlay muted playsInline className="w-full aspect-video object-cover" />
              </div>
            </div>
          ) : (
            <div className="rounded-xl shadow-subtle bg-surface-hover px-4 py-8 text-center">
              <img
                src={conversation.participantPhoto || "https://api.dicebear.com/9.x/avataaars/svg?seed=Caller"}
                alt={conversation.participantName}
                className="w-16 h-16 rounded-full object-cover mx-auto mb-3 ring-2 ring-border"
              />
              <div className="text-[13px] font-medium text-text-primary">{conversation.participantName}</div>
              <div className="text-[11px] text-text-muted mt-1">Voice call connected</div>
            </div>
          )}
          {needsPlaybackGesture && (
            <button
              onClick={resumeCallPlayback}
              className="mt-2 px-3 py-1.5 text-[11px] rounded-full shadow-subtle bg-surface-hover text-text-secondary hover:text-text-primary"
            >
              Tap to enable call audio
            </button>
          )}
          <audio ref={remoteAudioRef} autoPlay playsInline />
        </div>
      )}

      {callError && (
        <div className="my-3 px-4 py-2 rounded-xl bg-danger/10 border border-danger/20 text-[11px] text-danger">
          {callError}
        </div>
      )}

      <div className="flex-1 overflow-y-auto py-4 space-y-3 pr-1">
        {messagesLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-5 h-5 text-primary animate-spin" />
          </div>
        ) : (
          <>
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
                    <div className={`max-w-[75%] px-4 py-2.5 rounded-2xl text-[13px] leading-relaxed ${isOwn ? "bg-primary text-white rounded-br-sm" : "bg-surface-hover shadow-subtle text-text-primary rounded-bl-sm"}`}>
                      {msg.content && <div>{msg.content}</div>}
                      {msg.attachmentUrl && (
                        <img
                          src={msg.attachmentUrl}
                          alt="Message attachment"
                          className={`mt-2 rounded-xl border ${isOwn ? "border-white/20" : "border-border"} max-h-64 object-cover`}
                        />
                      )}
                      {msg.decryptError && (
                        <div className={`flex items-center gap-1 text-[11px] mt-1 ${isOwn ? "text-white/70" : "text-danger/80"}`}>
                          <Lock className="w-3 h-3" />
                          <span>{msg.content?.includes("Locked") ? "Unlock your keys to read" : msg.content?.includes("unavailable") ? "Key not on this device" : "Decryption failed"}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {!messagesLoading && messages.length === 0 && (
              <div className="text-center py-10 text-[13px] text-text-muted">
                No messages yet. Start the conversation.
              </div>
            )}
          </>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="shrink-0 pt-3 border-t border-border/50">
        <div className="flex items-end gap-2 bg-surface shadow-subtle rounded-2xl p-2">
          <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageSelect} />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading || sendingImage}
            className="p-2 rounded-full hover:bg-surface-hover disabled:opacity-50 text-text-muted hover:text-primary transition-colors shrink-0"
          >
            {uploading || sendingImage ? <Loader2 className="w-5 h-5 animate-spin" /> : <ImageIcon className="w-5 h-5" />}
          </button>
          <textarea value={newMessage} onChange={(e) => {
            setNewMessage(e.target.value);
            if (composerError) setComposerError("");
          }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
            placeholder="Type a message..." className="flex-1 bg-transparent text-[13px] text-text-primary placeholder:text-text-muted resize-none focus:outline-none min-h-[24px] max-h-[100px]" rows={1} />
          <button onClick={handleSend} disabled={!newMessage.trim()} className="p-2 bg-primary text-white rounded-full hover:bg-primary-hover disabled:opacity-40 transition-all shrink-0">
            <Send className="w-4 h-4" />
          </button>
        </div>
        {composerError && (
          <div className="mt-2 text-[11px] text-danger">{composerError}</div>
        )}
      </div>
    </div>
  );
}
