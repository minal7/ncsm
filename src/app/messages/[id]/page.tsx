"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { useConversations, useDirectMessages } from "@/hooks/useMessages";
import { MessageAccessPanel } from "@/components/messages/MessageAccessPanel";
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
  // DOMException is not consistently an Error across browsers. Check its
  // stable name first so permission/device errors remain actionable.
  if (err instanceof DOMException) {
    if (err.name === "NotAllowedError" || err.name === "SecurityError") {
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
  if (err instanceof Error) {
    const message = err.message || "";
    if (/insufficient permissions|permission-denied/i.test(message)) {
      return `${mode === "start" ? "Unable to start" : "Unable to answer"} call: call signaling is not permitted. Deploy Firestore rules and try again.`;
    }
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
  const { user, isDemoMode } = useAuth();
  const convId = params.id as string;
  const { conversations, loading: conversationsLoading } = useConversations({ intervalMs: 2500 });
  const conversation = conversations.find((c) => c.id === convId);
  const {
    messages,
    loading: messagesLoading,
    sendMessage,
    textMode,
    encryption,
  } = useDirectMessages(convId);
  const { upload, uploading } = useImageUpload();
  const [pinSetupScope, setPinSetupScope] = useState<string | null>(null);
  const [newMessage, setNewMessage] = useState("");
  const [sendingImage, setSendingImage] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [activeCall, setActiveCall] = useState<CallSession | null>(null);
  const [incomingCall, setIncomingCall] = useState<CallSession | null>(null);
  const [callError, setCallError] = useState<string>("");
  const [composerError, setComposerError] = useState("");
  const [needsPlaybackGesture, setNeedsPlaybackGesture] = useState(false);
  const [isCallConnecting, setIsCallConnecting] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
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

  const scrollToBottom = useCallback((smooth: boolean) => {
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);

  const handleMessagesScroll = useCallback(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }, []);

  // Keep the view pinned to the latest message, but only when the user is
  // already near the bottom, so history reads are not interrupted.
  useEffect(() => {
    if (atBottomRef.current) scrollToBottom(false);
  }, [messages, scrollToBottom]);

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
      if (!user || !conversation || isCallConnecting || activeCall || incomingCall) return;
      setCallError("");
      setIsCallConnecting(true);
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Camera and microphone calls require a secure browser context (HTTPS).");
        }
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
    [user, conversation, isCallConnecting, activeCall, incomingCall, convId, createPeerConnection, watchCall, cleanupCall]
  );

  const acceptIncomingCall = useCallback(async () => {
    if (!incomingCall || !user || isCallConnecting || activeCall) return;
    if (!incomingCall.offer) return;
    setCallError("");
    setIsCallConnecting(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera and microphone calls require a secure browser context (HTTPS).");
      }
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
  }, [incomingCall, user, isCallConnecting, activeCall, createPeerConnection, watchCall, cleanupCall]);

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

  const scope = `${currentUserId}:${convId}`;
  const settingUpPin = encryption.pinIsOptional && pinSetupScope === scope;
  if (!isDemoMode && (!encryption.canOpenMessages || settingUpPin)) {
    return <MessageAccessPanel key={`${scope}:${encryption.status}`} {...encryption} onBack={settingUpPin ? () => setPinSetupScope(null) : undefined} />;
  }

  const participantPhoto = conversation.participantPhoto ||
    `https://api.dicebear.com/9.x/avataaars/svg?seed=${encodeURIComponent(conversation.participantName || "Participant")}`;

  const canSendText = textMode === "standard" || textMode === "encrypted";
  const handleSend = async () => {
    if (!canSendText || !newMessage.trim() || sendingMessage) return;
    setComposerError("");
    atBottomRef.current = true;
    setSendingMessage(true);
    try {
      await sendMessage(newMessage.trim());
      setNewMessage("");
      scrollToBottom(true);
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : "Unable to send message.");
    } finally {
      setSendingMessage(false);
    }
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSendingImage(true);
    setComposerError("");
    atBottomRef.current = true;
    try {
      const url = await upload(file, `messages/${user?.uid || "anon"}`);
      await sendMessage({ attachmentUrl: url, attachmentType: "image" });
      scrollToBottom(true);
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

  const deliveryLabel = {
    encrypted: "New texts are end-to-end encrypted",
    standard: "Standard text (no end-to-end encryption)",
    checking: "Checking text encryption…",
    "needs-key": "Your key is needed to send encrypted text",
  }[textMode];
  const openSignIn = () => router.push("/signin");

  return (
    <div className="relative mx-auto mb-[-6rem] flex h-[calc(100dvh-140px)] max-w-2xl flex-col min-h-0 md:mb-0 md:h-[calc(100dvh-120px)]">
      <div className="flex items-center gap-3 pb-4 border-b border-border/50 shrink-0">
        <button onClick={() => router.push("/messages")} className="p-1.5 rounded-lg hover:bg-surface-hover transition-colors">
          <ArrowLeft className="w-5 h-5 text-text-muted" />
        </button>
        <Link href={`/user/${conversation.participantId}`} className="shrink-0 hover:opacity-80 transition-opacity">
          <img src={participantPhoto} alt={conversation.participantName} className="w-10 h-10 rounded-full object-cover ring-2 ring-border" />
        </Link>
        <div className="flex-1 min-w-0">
          <h2 className="font-semibold text-[13px] text-text-primary truncate">
            <Link href={`/user/${conversation.participantId}`}>{conversation.participantName}</Link>
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-text-muted">
            {isDemoMode ? (
              <Link href="/signin" className="hover:text-primary">Sign in to enable encrypted messages</Link>
            ) : (
              <>
                <span className="inline-flex items-center gap-1">
                  {textMode === "encrypted" && <Lock className="size-3 shrink-0" aria-hidden="true" />}
                  {deliveryLabel}
                </span>
                {encryption.pinIsOptional && (
                  <button type="button" onClick={() => setPinSetupScope(scope)} className="font-semibold text-primary hover:underline">
                    {encryption.status === "needs-legacy-key" || encryption.status === "key-unavailable" ? "Restore message key" : "Set up PIN encryption"}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => isDemoMode ? openSignIn() : startCall("audio")}
            disabled={!isDemoMode && (isCallConnecting || !!activeCall || !!incomingCall)}
            className="p-2 rounded-lg hover:bg-surface-hover disabled:opacity-50 transition-colors"
            title={isDemoMode ? "Sign in to start voice call" : "Start voice call"}
            aria-label={isDemoMode ? "Sign in to start voice call" : "Start voice call"}
          >
            <Phone className="w-4 h-4 text-text-muted" />
          </button>
          <button
            onClick={() => isDemoMode ? openSignIn() : startCall("video")}
            disabled={!isDemoMode && (isCallConnecting || !!activeCall || !!incomingCall)}
            className="p-2 rounded-lg hover:bg-surface-hover disabled:opacity-50 transition-colors"
            title={isDemoMode ? "Sign in to start video call" : "Start video call"}
            aria-label={isDemoMode ? "Sign in to start video call" : "Start video call"}
          >
            <Video className="w-4 h-4 text-text-muted" />
          </button>
        </div>
      </div>

      {incomingCall && !activeCall && (
        <div className="my-3 px-4 py-3 rounded-xl border border-primary/30 bg-primary/10 flex items-center justify-between gap-3">
          <div className="text-[13px] text-text-primary">
            Incoming {incomingCall.type === "video" ? "video" : "voice"} call from {conversation.participantName}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={declineIncomingCall} disabled={isCallConnecting} className="px-3 py-1.5 text-[11px] rounded-full bg-surface-hover shadow-subtle text-text-secondary disabled:opacity-50">
              Decline
            </button>
            <button onClick={acceptIncomingCall} disabled={isCallConnecting} className="px-3 py-1.5 text-[11px] rounded-full bg-primary text-white disabled:opacity-50">
              {isCallConnecting ? "Connecting…" : "Accept"}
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
                src={participantPhoto}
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

      <div
        ref={messagesContainerRef}
        onScroll={handleMessagesScroll}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-4 space-y-3 pr-1 overscroll-contain"
      >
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
                      {msg.content && !msg.decryptError && <div>{msg.content}</div>}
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
                          <span>{msg.content}</span>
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
      </div>

      <div className="shrink-0 pt-3 border-t border-border/50">
        <div className="flex items-end gap-2 bg-surface shadow-subtle rounded-2xl p-2">
          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={handleImageSelect} />
          <button
            onClick={() => fileInputRef.current?.click()}
            aria-label="Send an image"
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
            aria-label="Message" placeholder="Type a message..." className="flex-1 bg-transparent text-[13px] text-text-primary placeholder:text-text-muted resize-none focus:outline-none min-h-[24px] max-h-[100px]" rows={1} />
          <button onClick={handleSend} aria-label="Send message" disabled={!canSendText || sendingMessage || !newMessage.trim()} className="p-2 bg-primary text-white rounded-full hover:bg-primary-hover disabled:opacity-40 transition-all shrink-0">
            {sendingMessage ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </div>
        {composerError && (
          <div className="mt-2 text-[11px] text-danger">{composerError}</div>
        )}
      </div>
    </div>
  );
}
