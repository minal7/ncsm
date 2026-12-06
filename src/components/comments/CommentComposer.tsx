"use client";

import { useState, type ChangeEvent, type FormEvent, type RefObject } from "react";
import { Send } from "lucide-react";
import styles from "./CommentThread.module.css";

interface CommentComposerProps {
  label: string;
  sendLabel: string;
  onSubmit: (text: string) => Promise<void>;
  onCancel?: () => void;
  replyField?: RefObject<HTMLTextAreaElement | null>;
}

export function CommentComposer({ label, sendLabel, onSubmit, onCancel, replyField }: CommentComposerProps) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const disabled = !text.trim() || sending;
  const field = {
    "aria-label": label,
    placeholder: `${label}...`,
    value: text,
    disabled: sending,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setText(event.target.value),
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    setSending(true);
    setError("");
    try {
      await onSubmit(text.trim());
      setText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send your comment.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form aria-label={label} onSubmit={submit} className="min-w-0">
      {onCancel ? (
        <div className={`${styles.replyEditor} rounded-xl border border-border bg-surface-hover focus-within:border-primary`}>
          <textarea {...field} ref={replyField} autoFocus rows={2}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            className="block max-h-48 min-h-14 w-full resize-y rounded-t-xl bg-transparent px-3 py-2 text-[13px] text-text-primary placeholder:text-text-muted [field-sizing:content]"
          />
          <div className="flex flex-wrap justify-end gap-2 px-2 pb-2 text-xs font-medium">
            <button type="button" onClick={onCancel} disabled={sending} className="px-2 text-text-muted hover:text-text-primary">
              Cancel
            </button>
            <button type="submit" aria-label={sendLabel} disabled={disabled}
              className="rounded-full bg-primary px-3 py-1.5 text-white hover:bg-primary-hover disabled:opacity-40">
              Reply
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <input {...field} type="text"
            className="min-w-0 flex-1 rounded-xl border border-border bg-surface-hover px-3 py-2 text-[13px] text-text-primary placeholder:text-text-muted" />
          <button type="submit" aria-label={sendLabel} disabled={disabled}
            className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-white hover:bg-primary-hover disabled:opacity-40">
            <Send className="size-3.5" />
          </button>
        </div>
      )}
      {error && <p role="alert" className="mt-1 text-xs text-danger">{error}</p>}
    </form>
  );
}
