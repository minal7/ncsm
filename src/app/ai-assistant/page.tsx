"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { ChatMessage } from "@/types";
import {
  Send,
  Sparkles,
  Camera,
  Trash2,
  Bot,
  User,
  Lightbulb,
  Loader2,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { AssistantReply } from "./AssistantReply";

const suggestedQuestions = [
  "What are the best mods for a beginner on a Miata?",
  "How does a turbocharger work vs a supercharger?",
  "What should I look for when buying a used JDM car?",
  "Recommend a fun daily driver under $30k",
  "What's the difference between RWD, FWD, and AWD?",
  "How do I maintain my car's paint and clear coat?",
] as const;

const demoAnswers: Record<(typeof suggestedQuestions)[number], string> = {
  "What are the best mods for a beginner on a Miata?":
    `1. Catch up on **maintenance**.
2. Fit **good tires**.
3. Get an **alignment**.

Drive the car for a while before changing the suspension so you know what you want to improve.`,
  "How does a turbocharger work vs a supercharger?":
    `Both compress air going into the engine.

- A **turbocharger** uses exhaust energy to spin its compressor.
- Most **superchargers** are driven by the engine and build boost more directly with engine speed.`,
  "What should I look for when buying a used JDM car?":
    "Check **maintenance records, rust, modifications, and parts availability**.\n\nGet a pre-purchase inspection from a shop familiar with the model and verify the title before buying.",
  "Recommend a fun daily driver under $30k":
    `- A used **Mazda MX-5** if you only need two seats.
- **Civic Si** if you want four doors.
- **GTI** if you want a hatchback.

Compare local prices and set aside part of your budget for maintenance.`,
  "What's the difference between RWD, FWD, and AWD?":
    `- **Front-wheel drive (FWD)** sends power to the front wheels.
- **Rear-wheel drive (RWD)** sends power to the rear wheels.
- **All-wheel drive (AWD)** can send power to both axles. The way it distributes power varies by car.`,
  "How do I maintain my car's paint and clear coat?":
    `1. **Wash** with car shampoo and clean microfiber.
2. **Dry** without dragging dirt over the paint.
3. **Protect** the finish with wax or a sealant.

Clean bird droppings and bug residue before they sit too long.`,
};

type Identification = {
  make: string;
  model: string;
  year?: number;
  color?: string;
  notes?: string;
  confidence?: number;
};

function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("Could not read the selected photo."));
        return;
      }
      const commaIndex = result.indexOf(",");
      const metadata = result.slice(0, commaIndex);
      const mimeType = metadata.match(/^data:([^;]+)/)?.[1] || file.type;
      resolve({ base64: result.slice(commaIndex + 1), mimeType });
    };
    reader.onerror = () => reject(new Error("Could not read the selected photo."));
    reader.readAsDataURL(file);
  });
}

export default function AIAssistantPage() {
  const { user, loading: authLoading, isDemoMode, isFirebaseConfigured } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content:
        "**Hey there, gearhead!** I'm your AI car assistant powered by Gemini.\n\nI can help you with car identification, modification advice, buying tips, maintenance questions, or just chat about cars. What's on your mind?",
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isIdentifying, setIsIdentifying] = useState(false);
  const canUseLiveAi = !authLoading && !isDemoMode && (!isFirebaseConfigured || !!user);
  const messagesRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const container = messagesRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [messages]);

  const handleSend = async () => {
    if (!canUseLiveAi || !input.trim() || isLoading || isIdentifying) return;

    const userMessage: ChatMessage = {
      role: "user",
      content: input.trim(),
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsLoading(true);

    try {
      const token = user ? await user.getIdToken() : undefined;
      const response = await fetch("/api/gemini", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          message: userMessage.content,
          history: messages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });

      if (!response.ok) {
        throw new Error("API request failed");
      }

      const data = await response.json();

      const assistantMessage: ChatMessage = {
        role: "assistant",
        content: data.response || "Sorry, I couldn't process that. Please try again!",
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch {
      const errorMessage: ChatMessage = {
        role: "assistant",
        content:
          "I'm having trouble connecting right now. Please try again in a moment, or contact the site administrator if the issue persists.",
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSuggestion = (question: (typeof suggestedQuestions)[number]) => {
    if (isDemoMode) {
      const timestamp = new Date();
      setMessages((previous) => [
        ...previous,
        { role: "user", content: question, timestamp },
        { role: "assistant", content: demoAnswers[question], timestamp },
      ]);
      return;
    }
    setInput(question);
    inputRef.current?.focus();
  };

  const handleIdentifyPhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !canUseLiveAi || isLoading || isIdentifying) return;

    setIsIdentifying(true);
    try {
      const { base64, mimeType } = await fileToBase64(file);
      const token = user ? await user.getIdToken() : undefined;
      const response = await fetch("/api/identify-car", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ imageBase64: base64, mimeType }),
      });
      const data = (await response.json()) as {
        result?: Identification;
        error?: string;
      };
      if (!response.ok || !data.result) {
        throw new Error(data.error || "Could not identify that car.");
      }

      const result = data.result;
      const title = [result.year, result.make, result.model].filter(Boolean).join(" ");
      const details = [
        result.color && `**Color:** ${result.color}`,
        result.notes,
        result.confidence != null && `**Confidence:** ${Math.round(result.confidence * 100)}%`,
      ].filter(Boolean);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `I think this is a **${title || "car I couldn't identify"}**.${details.length ? `\n\n${details.join("\n")}` : ""}`,
          timestamp: new Date(),
        },
      ]);
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            error instanceof Error
              ? `I couldn't identify that photo: ${error.message}`
              : "I couldn't identify that photo. Please try again.",
          timestamp: new Date(),
        },
      ]);
    } finally {
      setIsIdentifying(false);
    }
  };

  const clearChat = () => {
    setMessages([
      {
        role: "assistant",
        content:
          "Chat cleared! What would you like to know about cars?",
        timestamp: new Date(),
      },
    ]);
  };

  return (
    <div className="max-w-3xl mx-auto flex flex-col h-[calc(100dvh-180px)] md:h-[calc(100dvh-120px)]">
      <div className="flex items-center justify-between mb-6 shrink-0">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-gradient-to-br from-primary to-accent rounded-[14px] shadow-elevated">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-[20px] font-bold tracking-tight text-text-primary">
              AI Car Assistant
            </h1>
            <p className="text-[11px] text-text-muted">
              Powered by Google Gemini
            </p>
          </div>
        </div>
        <button
          onClick={clearChat}
          disabled={isLoading || isIdentifying}
          className="p-2 rounded-full hover:bg-surface-hover text-text-muted hover:text-danger transition-colors"
          title="Clear chat"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      <div ref={messagesRef} className="min-h-0 flex-1 overflow-y-auto space-y-4 mb-4 pr-1" role="log" aria-label="Assistant conversation">
        {messages.map((message, index) => (
          <div
            key={index}
            className={`flex gap-3 animate-fade-in ${
              message.role === "user" ? "flex-row-reverse" : ""
            }`}
          >
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                message.role === "assistant"
                  ? "bg-gradient-to-br from-primary to-accent"
                  : "bg-surface-hover"
              }`}
            >
              {message.role === "assistant" ? (
                <Bot className="w-4 h-4 text-white" />
              ) : (
                <User className="w-4 h-4 text-text-secondary" />
              )}
            </div>
            <div
              className={`min-w-0 max-w-[80%] px-4 py-3 rounded-2xl text-[14px] leading-relaxed ${
                message.role === "user"
                  ? "bg-primary text-white rounded-tr-md"
                  : "bg-surface shadow-subtle text-text-primary rounded-tl-md"
              }`}
            >
              {message.role === "assistant" ? (
                <AssistantReply content={message.content} />
              ) : (
                <div className="whitespace-pre-wrap wrap-anywhere">{message.content}</div>
              )}
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex gap-3 animate-fade-in">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4 text-white" />
            </div>
            <div className="bg-surface shadow-subtle rounded-2xl rounded-tl-md px-4 py-3">
              <div className="flex gap-1.5">
                <div className="w-1.5 h-1.5 bg-text-muted rounded-full animate-bounce" />
                <div className="w-1.5 h-1.5 bg-text-muted rounded-full animate-bounce [animation-delay:0.2s]" />
                <div className="w-1.5 h-1.5 bg-text-muted rounded-full animate-bounce [animation-delay:0.4s]" />
              </div>
            </div>
          </div>
        )}

      </div>

      {(messages.length <= 1 || isDemoMode) && (
        <div className="mb-4 shrink-0">
          <div className="flex items-center gap-1.5 mb-2.5 text-[11px] text-text-muted">
            <Lightbulb className="w-3.5 h-3.5" />
            Try asking:
          </div>
          <div className="flex max-h-28 flex-wrap gap-2 overflow-y-auto p-0.5 sm:max-h-36">
            {suggestedQuestions.map((q) => (
              <button
                key={q}
                onClick={() => handleSuggestion(q)}
                className="px-3 py-1.5 bg-surface rounded-full text-[12px] text-text-secondary shadow-subtle hover:shadow-elevated hover:text-text-primary transition-all"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      )}

      {!authLoading && !canUseLiveAi ? (
        <p className="mb-2 text-xs text-text-secondary">
          {isDemoMode ? "Demo answers are examples. " : ""}
          {isFirebaseConfigured && <Link href="/signin" className="font-medium text-primary hover:underline">Sign in to ask your own questions or identify a photo.</Link>}
        </p>
      ) : null}
      {canUseLiveAi && <div className="shrink-0 bg-surface rounded-2xl p-3 shadow-elevated flex items-end gap-2">
        <input
          ref={photoInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={handleIdentifyPhoto}
          className="hidden"
        />
        <button
          onClick={() => photoInputRef.current?.click()}
          disabled={isIdentifying || isLoading}
          className="p-2 rounded-full hover:bg-surface-hover text-text-muted hover:text-primary transition-colors shrink-0 mb-0.5 disabled:opacity-40"
          title="Identify car from photo"
          aria-label="Identify car from photo"
        >
          {isIdentifying ? <Loader2 className="w-5 h-5 animate-spin" /> : <Camera className="w-5 h-5" />}
        </button>
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask me anything about cars..."
          className="flex-1 bg-transparent text-[14px] text-text-primary placeholder:text-text-muted resize-none focus:outline-none min-h-[24px] max-h-[120px]"
          rows={1}
        />
        <button
          onClick={handleSend}
          disabled={!input.trim() || isLoading || isIdentifying}
          aria-label="Send question"
          className="p-2 rounded-full bg-primary text-white hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed transition-all shrink-0 mb-0.5"
        >
          <Send className="w-4 h-4" />
        </button>
      </div>}
    </div>
  );
}
