import type { Firestore } from "firebase-admin/firestore";
import { DomUtils, parseDocument } from "htmlparser2";
import { eventRegion, inRegion, type EventRegion } from "../../src/lib/event-region";
import { digest, type Listing } from "../../src/lib/server/events/model";
import { linkedProfile, printedProfiles, profile, type OrganizerProfile, type Platform, type Reference } from "../../src/lib/server/events/organizer-profiles";
import { readFeed } from "./feeds";
import clubs from "./clubs.json";
import { bayOrganizers } from "./meta";

export const facebookOrganizers = ["peninsulamustangs", "carssanmateo", "CruisinNcars707", "Himproject26"];
export const seedAccounts = (platform: Platform) => platform === "instagram" ? bayOrganizers.map(([handle]) => handle) : facebookOrganizers;
const day = 86_400_000;
const age = 60 * day;
const keyOf = (p: OrganizerProfile) => p.platform + "-" + p.handle;
const norm = (name: string) => name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
const hostCredit = /\b(?:hosted by|organized by|organised by|presented by|co-host(?:ed)?(?: by)?|hosts?|organizers?|by:)\s*[:\-]?\s*$/i;
const shareCredit = /(?:\b(?:repost(?:ed)?(?: from| via| by)?|reshared from|shared from|original(?: post)? (?:by|from)|via)|🔁)\s*[:\-]?\s*$/i;
const unrelated = /\b(?:sponsor(?:s|ed by)?|benefit(?:ing|ting|s)?|photo(?:grapher| credit|s by)?|shot by|vendor|donations? to)\s*[:\-]?\s*$/i;
const baseTags = ["bayareacarmeets", "sanjosecarmeets", "eastbaycarmeets", "bayarealowriders", "bayareacarsandcoffee", "norcalcarmeets"];
const californiaTags = ["socalcarmeets", "bayareacarmeets", "sacramentocarmeets", "sandiegocarmeets", "fresnocarmeets", "lacarmeets", "inlandempirecarmeets", "centralcoastcarmeets", "orangecountycarmeets", "norcalcarmeets"];
const statewidePlaces = /socal|california|losangeles|^lacarmeet|sandiego|orangecounty|inlandempire|centralvalley|centralcoast|sacramento|fresno|bakersfield|stockton|monterey|redding|humboldt/;
const activeRegion = () => eventRegion(process.env.NCSM_EVENT_REGION);
export const localCarTag = (tag: string, region: EventRegion = activeRegion()) => tag.length <= 60 && /^[a-z0-9_]+$/.test(tag) &&
  (/bayarea|eastbay|southbay|northbay|sfbay|norcal|sanjose|oakland|sanfrancisco|sanmateo|santarosa|siliconvalley|peninsula/.test(tag) || (region !== "bay-area" && statewidePlaces.test(tag))) &&
  /carmeet|carsandcoffee|carscoffee|lowrider|carshow|carclub|cruise|automeet/.test(tag);

export function captionReferences(notes: string, fallback: Platform | undefined, organizer: string): Reference[] {
  const refs: Reference[] = [];
  const hosts = organizer.split(/\s+(?:and|x|with)\s+|[,&/]/i).map(norm).filter(Boolean);
  for (const line of notes.split(/\r?\n/)) {
    const pattern = /https?:\/\/[^\s<>"()]+|(?<![\w.@/])@([a-z0-9_][a-z0-9._-]{0,65})/gi;
    for (const match of line.matchAll(pattern)) {
      const before = line.slice(0, match.index).trimEnd(), tail = before.slice(-100);
      if (unrelated.test(tail)) continue;
      const platform = /\b(?:instagram|ig)\s*[:\-]?\s*$/i.test(tail) ? "instagram" :
        /\b(?:facebook|fb)\s*[:\-]?\s*$/i.test(tail) ? "facebook" : fallback;
      const found = match[1] ? platform && profile(platform, match[1].replace(/[.,]+$/, "")) : linkedProfile(match[0].replace(/[,;!.]+$/, ""), true);
      if (!found) continue;
      const isHost = hostCredit.test(tail) || hosts.includes(norm(found.handle)) ||
        (/^\s*(?:.{0,5}\s*)?(?:hosted by|organized by|co-hosted by|by:)\s/i.test(line) && !/\b(?:sponsor|photo|benefit|vendor)/i.test(before));
      refs.push({ ...found, role: isHost ? "host" : shareCredit.test(tail) ? "repost" : "tag" });
    }
    // Some Pages type their co-host usernames without the @ prefix in a byline.
    const byline = /^\s*(?:by:|hosted by|co-hosted by)\s*(.+)$/i.exec(line);
    if (fallback && byline) for (const word of byline[1].trim().split(/\s+(?:and|x)\s+|\s*[&,]\s*/i)) {
      if (!/^[a-z][a-z0-9._]{4,29}$/i.test(word) || !hosts.includes(norm(word))) continue;
      const found = profile(fallback, word);
      if (found) refs.push({ ...found, role: "host" });
    }
  }
  return refs;
}

type Evidence = OrganizerProfile & { role: Reference["role"] | "club"; url: string; publisher: string; occurrence: string; seen: number; outsideBay?: boolean };
type Tip = { listing?: Listing; url?: string; notes?: string; sourceName?: string; sourceRank?: number; submittedBy?: string;
  parseState?: string; status?: string; postedAt?: { toMillis(): number }; organizerReferences?: Reference[]; flyerOrganizerProfiles?: OrganizerProfile[] };

export function eventEvidence(tip: Tip, now: Date, region: EventRegion = activeRegion()): { sightings: Evidence[]; tags: string[] } {
  const listing = tip.listing, url = tip.url, seen = tip.postedAt?.toMillis();
  if (!listing || !url || !seen || seen > now.getTime() || seen < now.getTime() - age || tip.parseState !== "ready" ||
      !["pending", "published", "expired"].includes(tip.status || "") || !(tip.sourceRank || tip.submittedBy?.startsWith("feed:")) ||
      !inRegion(region, listing.city, listing.state)) return { sightings: [], tags: [] };
  const publisher = tip.sourceName || new URL(url).hostname;
  const platform = /^https:\/\/(?:www\.)?instagram\.com\//i.test(url) ? "instagram" :
    /^https:\/\/(?:www\.)?facebook\.com\//i.test(url) ? "facebook" : undefined;
  const refs = [...captionReferences(tip.notes || "", platform, listing.organizer),
    ...(tip.organizerReferences || []), ...printedProfiles(tip.flyerOrganizerProfiles).map(p => ({ ...p, role: "host" as const }))];
  const occurrence = digest(norm(listing.title), listing.date, norm(listing.city));
  const sightings: Evidence[] = [];
  for (const ref of refs) {
    const identity = profile(ref.platform, ref.handle);
    if (identity) sightings.push({ ...identity, role: ref.role, publisher, url, occurrence, seen, outsideBay: !inRegion("bay-area", listing.city, listing.state) });
  }
  const tags = [...(tip.notes || "").toLowerCase().matchAll(/#([a-z0-9_]+)/g)].map(m => m[1]).filter(tag => localCarTag(tag, region));
  return { sightings, tags };
}

export function officialProfiles(html: string) {
  const byPlatform = new Map<Platform, Map<string, OrganizerProfile>>();
  for (const a of DomUtils.getElementsByTagName("a", parseDocument(html).children)) {
    const account = linkedProfile(a.attribs.href);
    if (!account) continue;
    const description = [a.attribs.rel, a.attribs.class, a.attribs["aria-label"], a.attribs.title, DomUtils.textContent(a)].join(" ");
    if (!/(?:\bsocial|\bfacebook|\binstagram|\bme\b)/i.test(description)) continue;
    const names = byPlatform.get(account.platform) || new Map<string, OrganizerProfile>();
    names.set(account.handle, account);
    byPlatform.set(account.platform, names);
  }
  return [...byPlatform.values()].filter(names => names.size === 1).map(names => [...names.values()][0]);
}

const regionalOrganizers = [
  { id: "cars-and-coffee-la", calendar: "https://www.carsandcoffeela.com/", region: "california" },
  { id: "south-oc-cars-and-coffee", calendar: "https://www.southoccarsandcoffee.com/", region: "california" },
  { id: "san-diego-pca", calendar: "https://www.pcasdr.org/social", region: "california" },
  { id: "cal-club-scca", calendar: "https://www.calclub.com/", region: "california" },
];
async function clubEvidence(db: Firestore, now: Date, region: EventRegion) {
  const result: Evidence[] = [];
  for (const club of [...clubs, ...regionalOrganizers].filter(c => c.region === "bay-area" || (region !== "bay-area" && c.region === "california"))) {
    const url = new URL("/", club.calendar), ref = db.collection("eventOrganizerClubLinks").doc(club.id);
    const previous = await ref.get();
    let seen = previous.get("checkedAt")?.toMillis() || 0;
    let profiles = printedProfiles(previous.get("profiles"));
    if (now.getTime() - seen >= 7 * day) {
      try {
        profiles = officialProfiles(await readFeed(url));
        seen = now.getTime();
        await ref.set({ url: url.href, checkedAt: now, profiles });
      } catch { console.warn("Could not refresh the organizer links for " + club.id); }
    }
    if (seen >= now.getTime() - age) for (const identity of profiles) result.push({ ...identity, role: "club", publisher: club.id, url: url.href, occurrence: club.id, seen, outsideBay: club.region === "california" });
  }
  return result;
}

export function qualifiedAccounts(sightings: Evidence[]) {
  const byAccount = new Map<string, Evidence[]>();
  for (const sighting of sightings) {
    if (seedAccounts(sighting.platform).some(handle => handle.toLowerCase() === sighting.handle)) continue;
    const key = keyOf(sighting), list = byAccount.get(key);
    if (list) list.push(sighting);
    else byAccount.set(key, [sighting]);
  }
  const result = [];
  for (const [key, sightings] of byAccount) {
    const ranked = sightings.slice().sort((a, b) => Number(b.role !== "tag") - Number(a.role !== "tag") || b.seen - a.seen || a.url.localeCompare(b.url));
    const best = ranked[0], occurrences = new Set(sightings.map(s => s.occurrence)).size;
    if (best.role === "tag" && (occurrences < 2 || new Set(sightings.map(s => s.publisher)).size < 2)) continue;
    result.push({ key, platform: best.platform, handle: best.handle, sourceUrl: best.url, reason: best.role, occurrences,
      outsideBay: sightings.some(s => s.outsideBay), confirmed: sightings.some(s => s.role === "author"), lastEvidenceAt: new Date(Math.max(...sightings.map(s => s.seen))) });
  }
  return result;
}

export async function refreshOrganizers(db: Firestore, now: Date, region: EventRegion = activeRegion()) {
  const cutoff = new Date(now.getTime() - age);
  const [tips, trusted, existing] = await Promise.all([
    db.collection("eventTips").where("postedAt", ">=", cutoff).select("listing", "url", "submittedBy", "sourceRank", "sourceName", "notes", "postedAt", "parseState", "status", "organizerReferences", "flyerOrganizerProfiles").get(),
    clubEvidence(db, now, region),
    db.collection("eventOrganizerAccounts").where("lastEvidenceAt", ">=", cutoff).get(),
  ]);
  const tags = new Set<string>(), sightings = [...trusted];
  for (const doc of tips.docs) {
    const result = eventEvidence(doc.data(), now, region);
    sightings.push(...result.sightings);
    for (const tag of result.tags) tags.add(tag);
  }
  const found = qualifiedAccounts(sightings), previous = new Map(existing.docs.map(doc => [doc.id, doc]));
  const counts = { instagram: 0, facebook: 0, added: 0, tags: [...tags].sort() };
  const writer = db.bulkWriter();
  const writes: Promise<unknown>[] = [];
  for (const { key, ...data } of found) {
    counts[data.platform]++;
    const old = previous.get(key);
    previous.delete(key);
    const revision = digest(data.sourceUrl, data.reason, String(data.occurrences), String(data.confirmed), String(data.outsideBay), data.lastEvidenceAt.toISOString());
    if (!old?.get("eligible")) counts.added++;
    if (old?.get("evidenceRevision") === revision && old.get("eligible")) continue;
    writes.push(writer.set(db.collection("eventOrganizerAccounts").doc(key), { ...data, evidenceRevision: revision, eligible: true }, { merge: true }));
  }
  for (const doc of previous.values()) if (doc.get("eligible")) writes.push(writer.update(doc.ref, { eligible: false }));
  await Promise.all([...writes, writer.close()]);
  return counts;
}

type Candidate = OrganizerProfile & { lastAttemptAt?: { toMillis(): number }; confirmed?: boolean; outsideBay?: boolean; occurrences: number; reason: string };
export function rotateAccounts(candidates: Candidate[], limit: number, omit: string[] = [], region: EventRegion = activeRegion()) {
  const skip = new Set(omit.map(s => s.toLowerCase()));
  const sorted = candidates.filter(c => !skip.has(c.handle)).sort((a, b) =>
    (a.lastAttemptAt?.toMillis() || 0) - (b.lastAttemptAt?.toMillis() || 0) ||
    Number(b.reason !== "club") - Number(a.reason !== "club") || b.occurrences - a.occurrences || a.handle.localeCompare(b.handle));
  const known = sorted.filter(c => c.confirmed).slice(0, Math.floor(limit / 2));
  const regional = region !== "bay-area" && limit > 1 ? sorted.filter(c => c.outsideBay).slice(0, 1) : [];
  return [...new Set([...regional, ...known, ...sorted].map(c => c.handle))].slice(0, limit);
}

export async function candidateHandles(db: Firestore, platform: Platform, now: Date, limit: number, omit: string[] = [], unscannedOnly = false) {
  const docs = await db.collection("eventOrganizerAccounts").where("platform", "==", platform).where("eligible", "==", true).get();
  const candidates = docs.docs.filter(d => d.get("lastEvidenceAt")?.toMillis() >= now.getTime() - age &&
    (d.get("lastResult") !== "unavailable" || (d.get("lastAttemptAt")?.toMillis() || 0) < +now - 7 * day) &&
    (!unscannedOnly || !d.get("lastAttemptAt"))).map(d => d.data() as Candidate);
  return rotateAccounts(candidates, limit, omit);
}

export function rotatingHashtags(now: Date, observed: string[], region: EventRegion = activeRegion()) {
  const tags = [...new Set([...(region === "bay-area" ? baseTags : californiaTags), ...observed.filter(t => localCarTag(t, region)).sort()])];
  const start = Math.floor(now.getTime() / day) * 2 % tags.length;
  return [tags[start], tags[(start + 1) % tags.length]];
}
