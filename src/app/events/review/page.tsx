"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { getEventFlyers, listEventTips, reviewEventTip } from "@/lib/firestore";
import { eventCategories, type ReviewItem } from "@/lib/event-directory";

function FlyerEvidence({ id, count }: { id: string; count: number }) {
  const [images, setImages] = useState<string[]>([]), [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    if (count) getEventFlyers(id).then(result => { if (active) setImages(result.images); }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [id, count]);
  if (error) return <p role="alert" className="text-sm text-danger">The flyer could not be loaded. Refresh to review it.</p>;
  return images.map((image, index) => <img key={index} alt={"Submitted flyer " + (index + 1)} src={"data:image/jpeg;base64," + image} className="w-full max-h-96 rounded-lg object-contain bg-surface-hover" />);
}

export default function EventReview() {
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState<ReviewItem[]>([]), [waiting, setWaiting] = useState(false);
  const [next, setNext] = useState<string | null>(null), [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(""), [error, setError] = useState(""), [message, setMessage] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    if (!user) return;
    listEventTips(waiting).then(data => {
      if (active) { setItems(data.tips); setNext(data.next); setError(""); }
    }).catch(err => { if (active) setError(err.message); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [user, waiting, version]);
  const decide = useCallback(async (reports: ReviewItem[], action: "publish" | "dismiss") => {
    const [tip, ...related] = reports;
    setSaving(tip.id); setError("");
    try {
      await reviewEventTip(tip.id, tip.revision, action, related.map(({ id, revision }) => ({ id, revision })));
      const reviewed = new Set(reports.map(r => r.id));
      setItems(prev => prev.filter(v => !reviewed.has(v.id)));
      setMessage(action === "publish" ? "Approved and published to Events." : "Submission dismissed.");
    } catch (err) { setError(err instanceof Error ? err.message : "Review failed."); }
    finally { setSaving(""); }
  }, []);
  async function loadMore() {
    if (!next) return;
    setBusy(true);
    try { const page = await listEventTips(waiting, next); setItems(prev => [...prev, ...page.tips]); setNext(page.next); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not load submissions."); }
    finally { setBusy(false); }
  }
  const byOccurrence = new Map<string, ReviewItem[]>();
  for (const item of items) {
    const group = byOccurrence.get(item.occurrence);
    if (group && group.length < 30) group.push(item);
    else byOccurrence.set(group ? item.id : item.occurrence, [item]);
  }
  const groups = [...byOccurrence.values()].map(group => group.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id)));
  return <div className="max-w-3xl mx-auto space-y-5">
    <Link href="/events" className="text-sm text-primary">Back to events</Link>
    <h1 className="text-3xl font-bold">Event approvals</h1>
    {authLoading ? <p>Loading…</p> : !user ? <Link href="/signin" className="text-primary">Sign in as an event admin</Link> : <>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {[false, true].map(tab => <button key={String(tab)} aria-pressed={waiting === tab}
          className={"rounded-full px-4 py-2 " + (waiting === tab ? "bg-primary text-white" : "bg-surface")}
          onClick={() => { setWaiting(tab); setItems([]); setNext(null); setBusy(true); setMessage(""); setVersion(v => v + 1); }}>
          {tab ? "Awaiting details" : "Ready to approve"}</button>)}
        <button className="text-primary" onClick={() => { setVersion(v => v + 1); setBusy(true); }}>Refresh</button>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {message && <p role="status" className="text-sm text-success">{message}</p>}
      {busy && <p className="text-sm text-text-secondary">Loading submissions…</p>}
      {!busy && !error && !items.length && <p className="text-sm text-text-secondary">No submissions in this queue.</p>}
      {groups.map(group => {
        const [tip, ...related] = group;
        return <article key={tip.id} className="space-y-3 rounded-2xl bg-surface p-5 shadow-subtle">
        <h2 className="text-lg font-semibold">{tip.listing?.title || tip.sourceName}</h2>
        <FlyerEvidence id={tip.id} count={tip.imageCount} />
        {tip.listing?.image && <img src={tip.listing.image} alt="Original event flyer" className="max-h-80 rounded-lg object-contain" />}
        <div className="flex gap-3 text-xs text-text-secondary"><span>{tip.sourceName}</span>
          {tip.url && <a href={tip.url} target="_blank" rel="noreferrer" className="text-primary underline">Original announcement</a>}</div>
        {tip.listing && <div className="space-y-1 text-sm">
          <p>{new Date(tip.listing.date).toLocaleString("en-US", { timeZone: tip.listing.timeZone, dateStyle: "full",
            ...(tip.listing.timePrecision === "time" ? { timeStyle: "short" as const } : {}) })} · {tip.listing.timeZone}</p>
          <p>{tip.listing.location}{tip.listing.address && " · " + tip.listing.address}</p>
          <p>{eventCategories[tip.listing.category]}{tip.listing.organizer && " · " + tip.listing.organizer}</p>
          {tip.listing.description && <p>{tip.listing.description}</p>}
        </div>}
        {tip.reason && <p className="text-sm text-text-secondary">{tip.reason}</p>}
        {tip.notes && <details className="text-sm"><summary>Original caption</summary><p className="mt-2 whitespace-pre-line">{tip.notes}</p></details>}
        {related.map(report => <details key={report.id} className="text-sm"><summary>Also reported by {report.sourceName}</summary>
          <FlyerEvidence id={report.id} count={report.imageCount} />
          {report.listing?.image && <img src={report.listing.image} alt="Matching report flyer" className="max-h-80 rounded-lg object-contain" />}
          {report.url && <a href={report.url} target="_blank" rel="noreferrer" className="text-primary underline">Original announcement</a>}
        </details>)}
        <div className="flex gap-3">
          {tip.listing && tip.parseState === "ready" && <button className="rounded-full bg-primary text-white px-5 py-2 text-sm font-semibold" disabled={!!saving} onClick={() => decide(group, "publish")}>Approve and publish</button>}
          <button className="rounded-full bg-surface-hover px-5 py-2 text-sm" disabled={!!saving} onClick={() => decide(group, "dismiss")}>Dismiss</button>
        </div>
      </article>})}
      {next && <button className="text-primary" disabled={busy} onClick={loadMore}>Load more submissions</button>}
    </>}
  </div>;
}
