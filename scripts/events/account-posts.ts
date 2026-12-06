import type { Firestore } from "firebase-admin/firestore";
import { bayOrganizers } from "./meta";
import { socialPermalink, type FlyerPost } from "./public-social";

export const facebookOrganizers = ["peninsulamustangs", "carssanmateo", "CruisinNcars707", "Himproject26"];
export type Platform = "facebook" | "instagram";
const actorNames = { instagram: "apify~instagram-post-scraper", facebook: "apify~facebook-posts-scraper" };
const api = "https://api.apify.com/v2/";
const terminal = new Set(["FAILED", "TIMED-OUT", "ABORTED"]);
const day = 86_400_000;

type ProviderPost = {
  url?: string; shortCode?: string; ownerUsername?: string; pageName?: string; inputUrl?: string; facebookUrl?: string;
  caption?: string; text?: string; time?: string; timestamp?: string | number; displayUrl?: string; images?: string[];
  childPosts?: { displayUrl?: string }[]; media?: { thumbnail?: string; photo_image?: { uri?: string } }[];
  error?: string; errorDescription?: string;
};

function mediaUrl(raw: unknown): raw is string {
  if (typeof raw !== "string" || !URL.canParse(raw)) return false;
  const url = new URL(raw);
  return url.protocol === "https:" && !url.username && !url.password && !url.port && /(^|\.)(?:fbcdn\.net|cdninstagram\.com|fbsbx\.com)$/.test(url.hostname);
}

export function accountPost(platform: Platform, item: ProviderPost, now: Date): FlyerPost | null {
  const ig = platform === "instagram";
  const url = socialPermalink(item.url) || (ig && item.shortCode && /^[\w-]+$/.test(item.shortCode) ? "https://www.instagram.com/p/" + item.shortCode : "");
  if (!url || new URL(url).hostname !== "www." + platform + ".com") return null;
  const stamp = item.time || item.timestamp;
  const date = new Date(typeof stamp === "number" && stamp < 1e12 ? stamp * 1000 : stamp ?? "");
  if (!Number.isFinite(date.getTime()) || date > now || date.getTime() < now.getTime() - 30 * day) return null;
  const notes = (ig ? item.caption : item.text) || "";
  const gallery = ig ? [...(item.images || []), ...(item.childPosts || []).map(p => p.displayUrl)] :
    (item.media || []).map(media => media.photo_image?.uri || media.thumbnail);
  const imageUrls = [...new Set(gallery.filter(mediaUrl))].slice(0, 4);
  if (ig && !imageUrls.length && mediaUrl(item.displayUrl)) imageUrls.push(item.displayUrl);
  if (!imageUrls.length && !notes.trim()) return null;
  const name = ig ? item.ownerUsername : item.pageName;
  return { url, notes: notes.slice(0, 4000), imageUrls, postedAt: date, submittedBy: "feed:public-" + platform,
    sourceName: (ig ? "Instagram" : "Facebook") + (name ? (ig ? " @" : " · ") + name.slice(0, 100) : " organizer post") };
}

async function request(path: string, token: string, init?: RequestInit) {
  const response = await fetch(api + path, { ...init, redirect: "error", signal: AbortSignal.timeout(30_000),
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" } });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("Public account provider returned HTTP " + response.status);
  }
  return response.json();
}

function actorInput(platform: Platform, now: Date) {
  const since = new Date(now.getTime() - 14 * day).toISOString().slice(0, 10);
  const common = { onlyPostsNewerThan: since, resultsLimit: 3 };
  return platform === "instagram" ? { ...common, username: bayOrganizers.map(([name]) => name), dataDetailLevel: "basicData" } :
    { ...common, startUrls: facebookOrganizers.map(name => ({ url: "https://www.facebook.com/" + name + "/" })) };
}

const validId = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9]{8,40}$/.test(s);

// Record the reservation before creating a billable run. Every subsequent three-hour job
// can resume that run and its dataset, including if the import stopped while saving flyers.
export async function importPublicAccounts(db: Firestore, platform: Platform, token: string, now: Date,
  save: (posts: FlyerPost[]) => Promise<void>) {
  const date = now.toISOString().slice(0, 10);
  const ref = db.collection("eventSocialRuns").doc(date + "-" + platform);
  const input = actorInput(platform, now);
  const claim = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (snap.exists) return { start: false, complete: snap.get("complete") === true, runId: snap.get("runId") as string | undefined,
      reservedAt: snap.get("reservedAt").toMillis() as number };
    tx.create(ref, { platform, reservedAt: now, complete: false });
    return { start: true, complete: false, runId: undefined, reservedAt: now.getTime() };
  });
  if (claim.complete) return;
  const actor = "acts/" + actorNames[platform] + "/runs";
  let id = claim.runId;
  if (claim.start) {
    const maxItems = 3 * (platform === "instagram" ? bayOrganizers.length : facebookOrganizers.length);
    const run = await request(actor + "?timeout=240&maxTotalChargeUsd=0.07&maxItems=" + maxItems, token,
      { method: "POST", body: JSON.stringify(input) });
    id = run?.data?.id;
  } else if (!id) {
    // A lost start response may still have created a run. Match both its time and its saved input.
    // Never start another paid run for this platform and date.
    const recent = await request(actor + "?desc=true&limit=20", token);
    for (const possible of recent.data?.items || []) {
      const elapsed = Date.parse(possible.startedAt) - claim.reservedAt;
      if (elapsed < -5000 || elapsed > 120_000 || !validId(possible.defaultKeyValueStoreId) || !validId(possible.id)) continue;
      const saved = await request("key-value-stores/" + possible.defaultKeyValueStoreId + "/records/INPUT", token);
      if (Object.entries(input).every(([key, value]) => JSON.stringify(saved[key]) === JSON.stringify(value))) { id = possible.id; break; }
    }
  }
  if (!validId(id)) throw new Error("Could not confirm today's provider run. No duplicate run was started.");
  await ref.set({ runId: id }, { merge: true });
  const deadline = Date.now() + 270_000;
  while (Date.now() < deadline) {
    const { data: run } = await request("actor-runs/" + id + "?waitForFinish=18", token);
    if (terminal.has(run.status)) throw new Error("Public " + platform + " run " + run.status);
    if (run.status !== "SUCCEEDED") continue;
    if (!validId(run.defaultDatasetId)) throw new Error("Missing public post dataset");
    const fields = platform === "instagram" ? "url,shortCode,caption,ownerUsername,timestamp,images,displayUrl,childPosts" :
      "url,text,pageName,time,timestamp,media";
    const rows = await request("datasets/" + run.defaultDatasetId + "/items?limit=100&clean=true&fields=" + fields + ",error,errorDescription", token);
    if (!Array.isArray(rows)) throw new Error("Invalid public post dataset");
    const posts = rows.map(item => accountPost(platform, item, now)).filter((item): item is FlyerPost => item !== null);
    await save(posts);
    const errors = rows.filter(item => item.error || item.errorDescription).length;
    if (errors) throw new Error(errors + " account results were unavailable on " + platform);
    await ref.set({ complete: true, completedAt: new Date(), posts: posts.length }, { merge: true });
    return;
  }
  throw new Error("Public account run is still in progress and will resume at the next sync");
}
