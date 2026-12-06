import type { Firestore } from "firebase-admin/firestore";
import { linkedProfile, profile, type Platform, type Reference } from "../../src/lib/server/events/organizer-profiles";
import { candidateHandles, rotatingHashtags, seedAccounts } from "./organizer-discovery";
import { socialPermalink, type FlyerPost } from "./public-social";

export type { Platform } from "../../src/lib/server/events/organizer-profiles";
export type Channel = Platform | "instagram-discovery" | "facebook-discovery";
const actorNames = { instagram: "apify~instagram-post-scraper", facebook: "apify~facebook-posts-scraper", "instagram-discovery": "apify~instagram-scraper", "facebook-discovery": "apify~facebook-posts-scraper" };
const caps = { instagram: 0.05, facebook: 0.07, "instagram-discovery": 0.02, "facebook-discovery": 0.03 };
const platformFor = (channel: Channel): Platform => channel.startsWith("instagram") ? "instagram" : "facebook";
const api = "https://api.apify.com/v2/";
const terminal = new Set(["FAILED", "TIMED-OUT", "ABORTED"]);
const day = 86_400_000;

type ActorProfile = { username?: string; url?: string; profileUrl?: string; profile_url?: string; mobileUrl?: string; __typename?: string };
export type ProviderPost = {
  url?: string; shortCode?: string; ownerUsername?: string; pageName?: string; inputUrl?: string; facebookUrl?: string;
  caption?: string; text?: string; time?: string; timestamp?: string | number; displayUrl?: string; images?: string[];
  childPosts?: { displayUrl?: string; taggedUsers?: ActorProfile[] }[]; media?: { thumbnail?: string; photo_image?: { uri?: string } }[];
  taggedUsers?: ActorProfile[]; coauthorProducers?: ActorProfile[]; mentions?: string[]; textReferences?: ActorProfile[]; collaborators?: ActorProfile[];
  user?: ActorProfile; sharedPost?: { url?: string; facebookUrl?: string; user?: ActorProfile }; sharedPostUrl?: string; link?: string;
  error?: string; errorDescription?: string;
};

export function providerReferences(platform: Platform, item: ProviderPost) {
  const refs = new Map<string, Reference>();
  function add(identity: ReturnType<typeof profile>, role: Reference["role"]) {
    if (identity) refs.set(identity.platform + "/" + identity.handle + "/" + role, { ...identity, role });
  }
  if (platform === "instagram") {
    add(profile(platform, item.ownerUsername), "author");
    for (const coauthor of item.coauthorProducers || []) add(profile(platform, coauthor.username), "collaborator");
    for (const tag of [...(item.taggedUsers || []), ...(item.childPosts || []).flatMap(p => p.taggedUsers || [])]) add(profile(platform, tag.username), "tag");
    for (const handle of item.mentions || []) add(profile(platform, handle), "tag");
  } else {
    const author = linkedProfile(item.facebookUrl) || linkedProfile(item.inputUrl) || linkedProfile(item.url, true);
    add(author, "author");
    for (const page of item.collaborators || []) add(linkedProfile(page.profileUrl || page.profile_url || page.url), "collaborator");
    for (const page of item.textReferences || []) {
      if (page.__typename === "User") continue;
      add(linkedProfile(page.profile_url || page.url || page.mobileUrl), "tag");
    }
    for (const url of [item.sharedPost?.facebookUrl, item.sharedPost?.user?.profileUrl, item.sharedPost?.url, item.sharedPostUrl]) add(linkedProfile(url, true), "repost");
    if (item.link && /\/(?:posts|videos|p|reel)\//.test(item.link)) add(linkedProfile(item.link, true), "repost");
  }
  return [...refs.values()].slice(0, 45);
}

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
  if (!Number.isFinite(date.getTime()) || date > now || date.getTime() < now.getTime() - 14 * day) return null;
  const notes = (ig ? item.caption : item.text) || "";
  const gallery = ig ? [...(item.images || []), ...(item.childPosts || []).map(p => p.displayUrl)] :
    (item.media || []).map(media => media.photo_image?.uri || media.thumbnail);
  const imageUrls = [...new Set(gallery.filter(mediaUrl))].slice(0, 4);
  if (ig && !imageUrls.length && mediaUrl(item.displayUrl)) imageUrls.push(item.displayUrl);
  if (!imageUrls.length && !notes.trim()) return null;
  const name = ig ? item.ownerUsername : item.pageName;
  return { url, notes: notes.slice(0, 4000), imageUrls, postedAt: date, submittedBy: "feed:public-" + platform, organizerReferences: providerReferences(platform, item),
    sourceName: (ig ? "Instagram" : "Facebook") + (name ? (ig ? " @" : " · ") + name.slice(0, 100) : " organizer post") };
}

function matchesAccount(platform: Platform, row: ProviderPost, handle: string) {
  const identities = [linkedProfile(row.inputUrl), linkedProfile(row.facebookUrl), linkedProfile(row.url, true),
    profile(platform, platform === "instagram" ? row.ownerUsername : row.pageName)];
  return identities.some(identity => identity?.platform === platform && identity.handle === handle.toLowerCase());
}

export function accountResults(platform: Platform, rows: ProviderPost[], now: Date, accounts: string[] = seedAccounts(platform)) {
  const posts: FlyerPost[] = [];
  const accountsWithoutPublicPosts = new Set<string>();
  let emptyResults = 0, failedResults = 0;
  for (const row of rows) {
    // The provider returns a placeholder row for a quiet or private profile.
    if (row.error === "no_items") {
      emptyResults++;
      const raw = row.inputUrl || row.facebookUrl || row.url;
      if (raw && URL.canParse(raw)) {
        const url = new URL(raw);
        const handle = url.pathname.replace(/^\/|\/$/g, "").toLowerCase();
        const name = accounts.find(account => account.toLowerCase() === handle);
        if (name && url.hostname.replace(/^www\./, "") === platform + ".com") accountsWithoutPublicPosts.add(name);
      }
    } else if (platform === "facebook" && row.error === "not_available" && accounts.some(handle => matchesAccount(platform, row, handle))) {
      continue;
    } else if (row.error || row.errorDescription) {
      failedResults++;
    } else {
      const post = accountPost(platform, row, now);
      if (post) posts.push(post);
    }
  }
  return { posts, emptyResults, failedResults, accountsWithoutPublicPosts: [...accountsWithoutPublicPosts].sort() };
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

type ScanPlan = { accounts: string[]; hashtags: string[]; input: Record<string, unknown>; maxItems: number; maxChargeUsd: number };

type ChargeReceipt = { status?: string; finishedAt?: string; usageTotalUsd?: number; chargedEventCounts?: Record<string, number>;
  pricingInfo?: { pricingPerEvent?: { actorChargeEvents?: Record<string, { eventPriceUsd: number }> } } };
export function receiptCharges(run: ChargeReceipt, cap: number, now: Date) {
  const actualChargeUsd = run.usageTotalUsd;
  if (run.status !== "SUCCEEDED" || typeof actualChargeUsd !== "number" || !Number.isFinite(actualChargeUsd) || actualChargeUsd < 0) return {};
  const finished = Date.parse(run.finishedAt || "");
  const charges = Object.entries(run.chargedEventCounts || {});
  const prices = run.pricingInfo?.pricingPerEvent?.actorChargeEvents;
  // The first terminal response can still show a partially accounted charge. Reserve the full
  // run allowance until a later receipt has both the charge counts and their published unit prices.
  if (!Number.isFinite(finished) || +now - finished < 15 * 60_000 || !charges.length || !prices) return { actualChargeUsd };
  let requestedCost = 0;
  for (const [name, count] of charges) {
    const price = prices[name]?.eventPriceUsd;
    if (!Number.isInteger(count) || count < 0 || typeof price !== "number" || !Number.isFinite(price) || price < 0) return { actualChargeUsd };
    requestedCost += count * price;
  }
  if (!requestedCost || !actualChargeUsd) return { actualChargeUsd };
  const budgetChargeUsd = Math.max(actualChargeUsd, Math.min(cap, Math.ceil(requestedCost * 1e6 - 1e-7) / 1e6));
  return { actualChargeUsd, budgetChargeUsd };
}
export function scanPlan(channel: Channel, accounts: string[], hashtags: string[], now: Date, legacy = false): ScanPlan {
  const since = new Date(now.getTime() - 14 * day).toISOString().slice(0, 10);
  const limit = legacy || ((channel === "instagram" || channel === "facebook") && accounts.length <= seedAccounts(channel).length) ? 3 : 2;
  const common = { resultsLimit: limit, onlyPostsNewerThan: since };
  let input: Record<string, unknown>;
  if (channel === "instagram-discovery") {
    input = { ...common, resultsType: "posts", directUrls: [...accounts.map(name => "https://www.instagram.com/" + name + "/"),
      ...hashtags.map(tag => "https://www.instagram.com/explore/tags/" + tag + "/")] };
  } else if (channel === "instagram") {
    input = { ...common, username: accounts, dataDetailLevel: "basicData" };
  } else {
    // Facebook charges for this optional date filter. Current runs filter timestamps locally.
    input = { ...(legacy ? common : { resultsLimit: limit }), startUrls: accounts.map(name => ({ url: "https://www.facebook.com/" + name + "/" })) };
  }
  return { accounts, hashtags, input, maxChargeUsd: legacy ? 0.07 : caps[channel], maxItems: (accounts.length + hashtags.length) * limit };
}

async function planForDay(db: Firestore, channel: Channel, now: Date, tags: string[]) {
  if (channel === "facebook-discovery") {
    const date = now.toISOString().slice(0, 10);
    const daily = await db.getAll(...["facebook", "instagram", "instagram-discovery"].map(c => db.collection("eventSocialRuns").doc(date + "-" + c)));
    if (daily.some(d => !d.get("complete") || !Number.isFinite(d.get("budgetChargeUsd")) || d.get("budgetChargeUsd") < 0)) return;
    // Spend only settled, unused credit from all three completed runs, once per UTC date.
    const available = Math.floor((0.14 - daily.reduce((total, d) => total + d.get("budgetChargeUsd"), 0) + 1e-9) * 1000) / 1000;
    if (available < 0.015) return;
    const accounts = await candidateHandles(db, "facebook", now, 2, daily[0].get("plan.accounts") || seedAccounts("facebook"), true);
    if (!accounts.length) return;
    const plan = scanPlan(channel, accounts, [], now);
    return { ...plan, maxChargeUsd: Math.min(available, plan.maxChargeUsd) };
  }
  if (channel === "instagram-discovery") {
    const main = await db.collection("eventSocialRuns").doc(now.toISOString().slice(0, 10) + "-instagram").get();
    // Existing pilot reservations predate the split budget. Only use the remaining allowance
    // after the provider returns a final charge for a completed legacy run.
    const mainPlan = main.get("plan") as ScanPlan | undefined;
    const cost = main.get("budgetChargeUsd");
    if (!main.exists || (!mainPlan && !(main.get("complete") && typeof cost === "number" && cost >= 0 && cost <= caps.instagram))) return;
    const accounts = await candidateHandles(db, "instagram", now, 2, mainPlan?.accounts || seedAccounts("instagram"));
    return scanPlan(channel, accounts, rotatingHashtags(now, tags), now);
  }
  const seeds = seedAccounts(channel);
  const extras = await candidateHandles(db, channel, now, channel === "instagram" ? 4 : 2, seeds);
  return scanPlan(channel, [...extras, ...seeds], [], now);
}

const validId = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9]{8,40}$/.test(s);

// Record the reservation before creating a billable run. Every subsequent three-hour job
// can resume that run and its dataset, including if the import stopped while saving flyers.
export async function importPublicAccounts(db: Firestore, channel: Channel, token: string, now: Date,
  save: (posts: FlyerPost[]) => Promise<void>, tags: string[] = []) {
  const platform = platformFor(channel);
  const date = now.toISOString().slice(0, 10);
  const ref = db.collection("eventSocialRuns").doc(date + "-" + channel);
  const prior = await ref.get();
  if (prior.get("complete") && prior.get("discoveryMetadata") === 1) {
    if (prior.get("budgetChargeUsd") == null && validId(prior.get("runId"))) {
      const { data } = await request("actor-runs/" + prior.get("runId"), token);
      const costs = receiptCharges(data, prior.get("plan.maxChargeUsd") ?? 0.07, new Date());
      if (costs.actualChargeUsd != null) await ref.set(costs, { merge: true });
    }
    return;
  }
  const proposed = prior.exists ? undefined : await planForDay(db, channel, now, tags);
  const claim = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (snap.exists) return { start: false, complete: snap.get("complete") && snap.get("discoveryMetadata") === 1,
      plan: (snap.get("plan") as ScanPlan | undefined) || scanPlan(channel, seedAccounts(platform), [], now, true), runId: snap.get("runId") as string | undefined,
      reservedAt: snap.get("reservedAt").toMillis() as number };
    if (!proposed) return;
    tx.create(ref, { platform, channel, reservedAt: now, complete: false, plan: proposed });
    return { start: true, complete: false, plan: proposed, runId: undefined, reservedAt: now.getTime() };
  });
  if (!claim) { console.log(channel + ": no eligible inputs with available daily credit"); return; }
  if (claim.complete) return;
  const { plan } = claim;
  const actor = "acts/" + actorNames[channel] + "/runs";
  let id = claim.runId;
  if (claim.start) {
    const run = await request(actor + "?timeout=240&maxTotalChargeUsd=" + plan.maxChargeUsd + "&maxItems=" + plan.maxItems, token,
      { method: "POST", body: JSON.stringify(plan.input) });
    id = run?.data?.id;
  } else if (!id) {
    // A lost start response may still have created a run. Match both its time and its saved input.
    // Never start another paid run for this platform and date.
    const recent = await request(actor + "?desc=true&limit=20", token);
    for (const possible of recent.data?.items || []) {
      const elapsed = Date.parse(possible.startedAt) - claim.reservedAt;
      if (elapsed < -5000 || elapsed > 120_000 || !validId(possible.defaultKeyValueStoreId) || !validId(possible.id)) continue;
      const saved = await request("key-value-stores/" + possible.defaultKeyValueStoreId + "/records/INPUT", token);
      if (Object.entries(plan.input).every(([key, value]) => JSON.stringify(saved[key]) === JSON.stringify(value))) { id = possible.id; break; }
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
    const fields = platform === "instagram" ? "url,shortCode,caption,ownerUsername,timestamp,images,displayUrl,childPosts,mentions,taggedUsers,coauthorProducers" :
      "url,text,pageName,time,timestamp,media,facebookUrl,textReferences,collaborators,sharedPost,sharedPostUrl,link";
    const rows = await request("datasets/" + run.defaultDatasetId + "/items?limit=100&clean=true&fields=" + fields + ",inputUrl,error,errorDescription", token);
    if (!Array.isArray(rows)) throw new Error("Invalid public post dataset");
    const { posts, emptyResults, failedResults, accountsWithoutPublicPosts } = accountResults(platform, rows, now, plan.accounts);
    await save(posts);
    const accountOutcomes = plan.accounts.map(handle => {
      const records = (rows as ProviderPost[]).filter(row => matchesAccount(platform, row, handle));
      const recentPosts = records.filter(row => !row.error && !row.errorDescription && !!accountPost(platform, row, now)).length;
      let status = "empty";
      if (!records.length) status = "unreported";
      else if (records.some(r => (r.error || r.errorDescription) && r.error !== "no_items" &&
        !(platform === "facebook" && r.error === "not_available"))) status = "error";
      else if (recentPosts) status = "posts";
      else if (records.some(r => !r.error && !r.errorDescription)) status = "no-recent-posts";
      else if (records.some(r => r.error === "not_available")) status = "unavailable";
      return { handle, status, rows: records.length, recentPosts };
    });
    const unreported = channel === "facebook-discovery" ? accountOutcomes.filter(r => r.status === "unreported").length : 0;
    const batch = db.batch();
    for (const { handle, status, recentPosts } of accountOutcomes.filter(r => !seedAccounts(platform).some(seed => seed.toLowerCase() === r.handle.toLowerCase()))) {
      const attempt = new Date(claim.reservedAt);
      batch.set(db.collection("eventOrganizerAccounts").doc(platform + "-" + handle), { lastAttemptAt: attempt,
        lastResult: status, recentPosts, ...(!["error", "unreported", "unavailable"].includes(status) && { lastCheckedAt: attempt }) }, { merge: true });
    }
    batch.set(ref, { posts: posts.length, emptyResults, failedResults, accountsWithoutPublicPosts, accountOutcomes, discoveryMetadata: 1,
      ...receiptCharges(run, plan.maxChargeUsd, new Date()),
      complete: !failedResults && !unreported, ...(!failedResults && !unreported && { completedAt: new Date() }) }, { merge: true });
    await batch.commit();
    for (const row of accountOutcomes.filter(o => o.status === "unavailable")) console.warn(platform + "/" + row.handle + " has no publicly available Page at this URL");
    if (emptyResults) console.log(channel + ": " + emptyResults + " inputs returned no public posts in the scan window");
    if (failedResults) throw new Error(failedResults + " account results failed on " + platform);
    if (unreported) throw new Error(unreported + " requested Facebook Pages have no identifiable provider response");
    return;
  }
  throw new Error("Public account run is still in progress and will resume at the next sync");
}
