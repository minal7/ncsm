"use client";

import { useState, useRef, useEffect } from "react";
import { ChatMessage } from "@/types";
import {
  Send,
  Sparkles,
  Camera,
  Trash2,
  Bot,
  User,
  Lightbulb,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

const suggestedQuestions = [
  "What are the best mods for a beginner on a Miata?",
  "How does a turbocharger work vs a supercharger?",
  "What should I look for when buying a used JDM car?",
  "Recommend a fun daily driver under $30k",
  "What's the difference between RWD, FWD, and AWD?",
  "How do I maintain my car's paint and clear coat?",
];

export default function AIAssistantPage() {
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content:
        "Hey there, gearhead! I'm your AI car assistant powered by Gemini. I can help you with car identification, modification advice, buying tips, maintenance questions, or just chat about cars. What's on your mind?",
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;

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
          "I'm having trouble connecting right now. Make sure your Gemini API key is configured in the environment variables. In the meantime, feel free to ask me anything - I'll do my best to help once the connection is restored!",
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

  const handleSuggestion = (question: string) => {
    setInput(question);
    inputRef.current?.focus();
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
    <div className="max-w-3xl mx-auto flex flex-col h-[calc(100vh-180px)] md:h-[calc(100vh-120px)]">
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
          className="p-2 rounded-full hover:bg-surface-hover text-text-muted hover:text-danger transition-colors"
          title="Clear chat"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto space-y-4 mb-4 pr-1">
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
              className={`max-w-[80%] px-4 py-3 rounded-2xl text-[14px] leading-relaxed ${
                message.role === "user"
                  ? "bg-primary text-white rounded-tr-md"
                  : "bg-surface shadow-subtle text-text-primary rounded-tl-md"
              }`}
            >
              <div className="whitespace-pre-wrap">{message.content}</div>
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

        <div ref={messagesEndRef} />
      </div>

      {messages.length <= 1 && (
        <div className="mb-4 shrink-0">
          <div className="flex items-center gap-1.5 mb-2.5 text-[11px] text-text-muted">
            <Lightbulb className="w-3.5 h-3.5" />
            Try asking:
          </div>
          <div className="flex flex-wrap gap-2">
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

      <div className="shrink-0 bg-surface rounded-2xl p-3 shadow-elevated flex items-end gap-2">
        <button onClick={() => alert("Car photo identification coming soon!")} className="p-2 rounded-full hover:bg-surface-hover text-text-muted hover:text-primary transition-colors shrink-0 mb-0.5" title="Identify car from photo">
          <Camera className="w-5 h-5" />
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
          disabled={!input.trim() || isLoading}
          className="p-2 rounded-full bg-primary text-white hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed transition-all shrink-0 mb-0.5"
        >
          <Send className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
