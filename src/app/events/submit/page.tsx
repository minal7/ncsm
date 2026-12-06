"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { shareEventTip } from "@/lib/firestore";

async function readFlyer(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    for (const max of [1600, 1200, 900]) {
      const ratio = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * ratio);
      canvas.height = Math.round(bitmap.height * ratio);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("This browser could not open the flyer.");
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const jpeg = canvas.toDataURL("image/jpeg", 0.84).split(",")[1];
      if (jpeg && jpeg.length <= 720_000) return jpeg;
    }
    throw new Error("Choose a smaller flyer.");
  } finally { bitmap.close(); }
}
const inputClass = "w-full rounded-xl border border-border bg-background px-3 py-2 text-sm";
export default function SubmitEvent() {
  const { user, loading, isDemoMode } = useAuth();
  const [needsFlyer, setNeedsFlyer] = useState(false);
  const [file, setFile] = useState<File>(), [url, setUrl] = useState(""), [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false), [sent, setSent] = useState(false), [error, setError] = useState("");
  const [pasted, setPasted] = useState(false);
  useEffect(() => {
    if (!user || isDemoMode || sent || busy) return;
    function paste(event: ClipboardEvent) {
      const image = Array.from(event.clipboardData?.items || []).find(item => item.type.startsWith("image/"))?.getAsFile();
      if (!image) return;
      event.preventDefault();
      setFile(image);
      setPasted(true);
      setError("");
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [user, isDemoMode, sent, busy]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const flyer = file ? await readFlyer(file) : undefined;
      const result = await shareEventTip(url, notes, flyer);
      if (result.needsFlyer) setNeedsFlyer(true);
      else setSent(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not send the flyer."); }
    finally { setBusy(false); }
  }
  return <div className="max-w-lg mx-auto space-y-5">
    <Link href="/events" className="text-sm text-primary">Back to events</Link>
    <h1 className="text-3xl font-bold text-text-primary">Share a meet</h1>
    <p className="text-sm text-text-secondary">Send the flyer you saw on Instagram, Facebook or a club page. NCSM reads the event details and sends them to an admin for approval.</p>
    {sent ? <div role="status" className="rounded-2xl bg-surface p-5"><h2 className="font-semibold">Flyer received</h2><Link href="/events" className="text-sm text-primary">Browse events</Link></div>
      : loading ? <p>Loading…</p> : !user || isDemoMode ? <Link className="inline-flex rounded-full bg-primary px-5 py-2 text-white" href="/signin">Sign in to share a meet</Link>
      : <form onSubmit={submit} className="space-y-4 rounded-2xl bg-surface p-5 shadow-subtle">
        {needsFlyer && <p role="status" className="text-sm text-text-secondary">Link saved. Attach a screenshot so NCSM can read the flyer now.</p>}
        <label className="block space-y-1 text-sm font-medium">Flyer or screenshot
          <input type="file" accept="image/jpeg,image/png,image/webp" className={inputClass} onChange={e => { setFile(e.target.files?.[0]); setPasted(false); }} />
        </label>
        <p className="text-xs text-text-secondary" role="status">{pasted ? "Pasted screenshot attached." : "You can also paste a screenshot."}</p>
        <label className="block space-y-1 text-sm font-medium">Original post or event link
          <input type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://" className={inputClass} />
        </label>
        <details><summary className="cursor-pointer text-sm text-text-secondary">Add the caption</summary>
          <textarea aria-label="Caption" value={notes} maxLength={4000} onChange={e => setNotes(e.target.value)} className={inputClass + " mt-2"} />
        </details>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <button disabled={busy || (!url.trim() && !file) || (needsFlyer && !file && !notes.trim())} className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {busy ? "Sending…" : "Send to NCSM"}
        </button>
      </form>}
  </div>;
}
