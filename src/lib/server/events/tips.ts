import { randomUUID } from "node:crypto";
import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import { sourceUrl } from "../../event-directory";
import { eventRegion, eventRegions, type EventRegion } from "../../event-region";
import { digest, listingExpiry, matchKey, type Listing } from "./model";
import { maxFlyerBytes, parseFlyer, checkPublisherFlyer, type FlyerInput } from "./flyers";
import { writeListing } from "./store";

export class TipError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
export function canonicalTipUrl(raw: unknown) {
  const link = sourceUrl(raw);
  if (!link) throw new TipError("Use an HTTPS link to the original announcement.");
  const url = new URL(link);
  url.hash = "";
  for (const key of Array.from(url.searchParams.keys())) {
    if (/^(utm_|fbclid$|igsh(id)?$|mibextid$|refsrc$)/i.test(key)) url.searchParams.delete(key);
  }
  if (/^(?:www\.|m\.)?(facebook|instagram)\.com$/.test(url.hostname)) url.hostname = url.hostname.replace(/^(?:www\.|m\.)?/, "www.");
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  url.searchParams.sort();
  return url.href;
}

type TipInput = { url?: unknown; notes?: unknown; submittedBy: string; sourceName?: string; creditUrl?: string; images?: Buffer[]; postedAt?: Date; originKey?: string; sourceVersion?: string; sourceRank?: number; unknownPostDate?: boolean };

export async function submitTip(db: Firestore, input: TipInput) {
  const url = input.url ? canonicalTipUrl(input.url) : "";
  const images = input.images || [];
  if (!url && !images.length) throw new TipError("Share a flyer image or the link to its announcement.");
  if (images.length > 4 || images.some(b => b.length > maxFlyerBytes)) throw new TipError("Flyer is too large.");
  if (input.notes != null && (typeof input.notes !== "string" || input.notes.length > 4000)) throw new TipError("Use up to 4,000 characters for the announcement.");
  const notes = String(input.notes ?? "").trim();
  const id = input.originKey ? digest("organizer-flyer", input.originKey) : url ? digest(url) : digest("flyer", images[0].toString("base64"));
  const ref = db.collection("eventTips").doc(id);
  const result = await db.runTransaction(async tx => {
    const previous = await tx.get(ref);
    if (input.sourceRank && Number(previous.get("sourceRank")) > input.sourceRank) return { id, created: false };
    // A member can share a link before the connected account supplies its caption or image.
    const enrich = previous.exists && previous.get("status") === "pending" &&
      ((!previous.get("imageCount") && images.length > 0) || (!previous.get("notes") && notes));
    const oldVersion = previous.get("sourceVersion");
    const changed = Boolean(input.sourceVersion && input.sourceVersion !== oldVersion &&
      (oldVersion || ["pending", "published"].includes(previous.get("status"))));
    if (previous.exists && !enrich && !changed) {
      if (input.sourceVersion && (!oldVersion || (input.sourceRank || 0) > (previous.get("sourceRank") || 0))) {
        tx.update(ref, { sourceVersion: input.sourceVersion, sourceRank: input.sourceRank || 0 });
      }
      return { id, created: false };
    }
    const now = new Date();
    if (changed && previous.get("status") === "published" && previous.get("listing")) {
      await writeListing(db, tx, { ...previous.get("listing"), status: "withdrawn" }, now);
    }
    const replacesMedia = changed && Boolean(oldVersion);
    const previousCount = Number(previous.get("imageCount")) || 0;
    const imageCount = images.length || (replacesMedia ? 0 : previousCount);
    tx.set(ref, { kind: "flyer", url, notes: notes || (replacesMedia ? "" : previous.get("notes")) || "", status: "pending",
      sourceName: input.sourceName || previous.get("sourceName") || (url ? new URL(url).hostname.replace(/^www\./, "") : "Community flyer"),
      creditUrl: input.creditUrl || null,
      sourceVersion: input.sourceVersion || previous.get("sourceVersion") || "", submittedBy: previous.get("submittedBy") || input.submittedBy, createdAt: previous.get("createdAt") || now,
      postedAt: input.postedAt || previous.get("postedAt") || now, imageCount,
      ...(images.length ? { mediaOrigin: input.submittedBy.startsWith("feed:") ? "public-feed" : "member", coverIndex: null } : {}),
      unknownPostDate: input.unknownPostDate ?? previous.get("unknownPostDate") ?? false,
      sourceRank: input.sourceRank || previous.get("sourceRank") || 0,
      parseState: "queued", parseToken: null, parseDue: now, reviewUntil: null, reason: "", listing: null }, { merge: true });
    images.forEach((bytes, i) => tx.set(ref.collection("evidence").doc(String(i)), { bytes }));
    for (let i = imageCount; i < previousCount; i++) tx.delete(ref.collection("evidence").doc(String(i)));
    return { id, created: !previous.exists };
  });
  return result;
}

export async function getFlyerImages(db: Firestore, id: string) {
  const docs = await db.collection("eventTips").doc(id).collection("evidence").orderBy("__name__").limit(4).get();
  return docs.docs.map(doc => doc.get("bytes") as Buffer);
}

// A short lease allows the scheduled worker to recover after a parser timeout or process exit.
export async function processTip(db: Firestore, id: string, parser = parseFlyer) {
  const ref = db.collection("eventTips").doc(id);
  const token = randomUUID();
  const input = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const due = snap.get("parseDue")?.toMillis();
    if (snap.get("status") !== "pending" || due == null || due > Date.now()) return null;
    tx.update(ref, { parseState: "processing", parseToken: token, parseDue: new Date(Date.now() + 5 * 60_000) });
    return { id, url: snap.get("url"), sourceName: snap.get("sourceName"), creditUrl: snap.get("creditUrl"), notes: snap.get("notes"), postedAt: (snap.get("postedAt") || snap.get("createdAt")).toDate(), unknownPostDate: snap.get("unknownPostDate") === true,
      calendar: snap.get("kind") === "calendar" ? snap.get("listing") as Listing : null };
  });
  if (!input) return;
  let update;
  try {
    const result = input.calendar ? await checkPublisherFlyer(input.calendar) : await parser({ ...input, images: await getFlyerImages(db, id) } as FlyerInput);
    const listing = input.calendar || result.listing;
    update = { parseState: result.state, reason: result.reason, listing, revision: token, parseDue: null, assessedRegion: eventRegion(process.env.NCSM_EVENT_REGION),
      flyerOrganizerProfiles: result.state === "ready" ? result.organizerProfiles || [] : [],
      coverIndex: result.state === "ready" ? result.coverIndex ?? null : null,
      reviewUntil: listing && result.state !== "excluded" ? listingExpiry(listing) : null,
      status: result.state === "excluded" ? "excluded" : "pending" };
  } catch {
    update = { parseState: "retry", reason: "Flyer processing will retry automatically.", parseDue: new Date(Date.now() + 15 * 60_000) };
  }
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (snap.get("parseToken") === token && snap.get("status") === "pending") tx.update(ref, { ...update, parseToken: null });
  });
  return update.parseState;
}

export async function reviewTip(db: Firestore, uid: string, input: Record<string, unknown>) {
  if (input.action !== "publish" && input.action !== "dismiss") throw new TipError("Choose approve or dismiss.");
  if (input.related != null && (!Array.isArray(input.related) || input.related.length > 29)) throw new TipError("Invalid related submissions.");
  const decisions = [input, ...(Array.isArray(input.related) ? input.related : [])];
  const refs = decisions.map(item => {
    if (typeof item?.id !== "string" || !/^[a-f0-9]{64}$/.test(item.id) || typeof item.revision !== "string") throw new TipError("Invalid submission.");
    return db.collection("eventTips").doc(item.id);
  });
  if (new Set(refs.map(ref => ref.id)).size !== refs.length) throw new TipError("Duplicate submission.");
  return db.runTransaction(async tx => {
    const tips = await tx.getAll(...refs);
    if (tips.some(tip => !tip.exists)) throw new TipError("Submission not found.", 404);
    if (tips.some(tip => tip.get("status") !== "pending")) throw new TipError("This submission has already been reviewed.", 409);
    if (tips.some((tip, i) => decisions[i].revision !== (tip.get("revision") || tip.get("signature") || ""))) {
      throw new TipError("This draft has changed. Refresh and review it again.", 409);
    }
    const now = new Date();
    const listings = tips.map(tip => tip.get("listing") as Listing | null);
    const first = listings[0];
    if (tips.length > 1 && (!first || !matchKey(first) || listings.some(l => !l || matchKey(l) !== matchKey(first)) ||
        tips.some(t => t.get("parseState") !== "ready" || t.get("eventId")))) throw new TipError("The reports no longer match.", 409);
    let eventId: string | null = null;
    if (input.action === "publish") {
      if (!first || tips.some(t => t.get("parseState") !== "ready") ||
          listings.some(l => !l || l.status !== "scheduled" || listingExpiry(l) < now)) {
        throw new TipError("This announcement needs confirmed details and an upcoming date before approval.", 409);
      }
      ({ eventId } = await writeListing(db, tx, first, now, listings.slice(1) as Listing[]));
    }
    for (const ref of refs) tx.update(ref, { status: eventId ? "published" : "dismissed", reviewedBy: uid, reviewedAt: now, eventId, parseDue: null, reviewUntil: null });
    return { eventId };
  });
}

export async function expireTips(db: Firestore, now: Date) {
  const due = await db.collection("eventTips").where("reviewUntil", ">", new Date(0)).where("reviewUntil", "<", now).limit(300).get();
  if (due.empty) return 0;
  return db.runTransaction(async tx => {
    const current = await tx.getAll(...due.docs.map(doc => doc.ref));
    const expired = current.filter(doc => doc.get("status") === "pending" && doc.get("reviewUntil")?.toDate() < now);
    for (const doc of expired) tx.update(doc.ref, { status: "expired", reason: "The announced event has ended.", reviewUntil: null, parseDue: null });
    return expired.length;
  });
}

export async function revisitOutsideRegion(db: Firestore, region: EventRegion, now: Date) {
  if (region === "bay-area") return 0;
  const reports = await db.collection("eventTips").where("reason", "==", "Outside the active collection area.")
    .select("assessedRegion", "status", "sourceRank", "submittedBy", "postedAt").get();
  const limit = eventRegions.indexOf(region);
  const eligible = (doc: DocumentSnapshot) => doc.get("status") === "excluded" &&
    (doc.get("sourceRank") > 0 || String(doc.get("submittedBy") || "").startsWith("feed:")) &&
    doc.get("postedAt")?.toMillis() >= now.getTime() - 60 * 86400_000 && eventRegions.indexOf(eventRegion(doc.get("assessedRegion"))) < limit;
  const due = reports.docs.filter(eligible).slice(0, 100);
  if (!due.length) return 0;
  return db.runTransaction(async tx => {
    const current = (await tx.getAll(...due.map(d => d.ref))).filter(d => d.exists && d.get("reason") === "Outside the active collection area." && eligible(d));
    for (const doc of current) tx.update(doc.ref, { status: "pending", parseState: "queued", parseDue: now, reason: "" });
    return current.length;
  });
}
