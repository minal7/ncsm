import type { DocumentSnapshot, Firestore, Transaction } from "firebase-admin/firestore";
import sharp from "sharp";
import { downloadFlyer } from "./flyers";
import type { Listing } from "./model";
import { eventIds, resolveEvent } from "./aliases";

const eventIdPattern = /^evt-[a-f0-9]{64}$/;
type EventImage = { bytes: Buffer; kind: "source-flyer" | "source-photo" | "listing-cover" };

export function directoryImage(id: string, published: boolean, original: unknown) {
  return published && eventIdPattern.test(id) ? "/api/events/" + id + "/image" : String(original || "");
}

function calendarImage(listing: Listing) {
  if (!listing.image || !URL.canParse(listing.image)) return;
  const url = new URL(listing.image);
  if (url.protocol !== "https:" || url.username || url.password || url.port) return;
  if (listing.feed === "golden-gate-bmw" && url.hostname === "images.squarespace-cdn.com") return url;
  if (listing.feed === "norcal-car-culture" && url.origin === "https://norcalcarculture.com" && url.pathname.startsWith("/wp-content/uploads/")) return url;
  if (listing.feed === "cars-coffee-peninsula" && url.origin === "https://breakerscaferedwoodcity.com" && url.pathname.startsWith("/_studio/")) return url;
  if (listing.imageSource?.url === "https://edens.com/property/strawberry-village/" && url.origin === "https://edens.com" && url.pathname.startsWith("/wp-content/uploads/")) return url;
  if (listing.feed.startsWith("ryvve-") && url.hostname === "firebasestorage.googleapis.com") return url;
}

async function savedFlyer(tx: Transaction, tip: DocumentSnapshot) {
  const count = tip.get("imageCount"), index = tip.get("coverIndex") ?? 0;
  if (!Number.isInteger(index) || index < 0 || index >= count || !count || tip.get("parseState") !== "ready" || tip.get("status") !== "published") return;
  const origin = tip.get("mediaOrigin");
  if (origin !== "public-feed" && (origin != null || !String(tip.get("submittedBy") || "").startsWith("feed:"))) return;
  const photo = await tx.get(tip.ref.collection("evidence").doc(String(index)));
  // An older public feed's original bytes have the same commit timestamp as the parent submission.
  if (!photo.exists || (origin == null && !photo.updateTime?.isEqual(tip.createTime!))) return;
  const bytes: unknown = photo.get("bytes");
  if (Buffer.isBuffer(bytes) && bytes[0] === 0xff && bytes[1] === 0xd8) return bytes;
}

const xml = (s: string) => s.replace(/[<>&"']/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
async function listingCover(event: DocumentSnapshot) {
  const words = String(event.get("title") || "Car meet").slice(0, 150).split(/\s+/);
  const lines = [""];
  for (const word of words) {
    if (lines.at(-1)!.length + word.length > 32 && lines.at(-1) && lines.length < 3) lines.push("");
    lines[lines.length - 1] = (lines.at(-1) + " " + word).trim();
  }
  const date = event.get("date")?.toDate();
  const day = date?.toLocaleDateString("en-US", { timeZone: event.get("timeZone") || "America/Los_Angeles", month: "long", day: "numeric", year: "numeric" }) || "";
  const details = [day, event.get("location")].filter(Boolean).join("  ·  ");
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540"><rect width="960" height="540" fill="#152536"/><g font-family="sans-serif" fill="#ffffff"><text x="56" y="72" font-size="22" fill="#a0d3fb">NCSM  /  EVENT COVER</text>' +
    lines.map((line, i) => '<text x="56" y="' + (180 + 62 * i) + '" font-size="47" font-weight="bold">' + xml(line.length > 34 ? line.slice(0, 32) + "…" : line) + '</text>').join("") +
    '<text x="56" y="458" font-size="28">' + xml(details) + '</text></g></svg>';
  return sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer();
}

export async function publicEventImage(db: Firestore, id: string): Promise<EventImage | undefined> {
  if (!eventIdPattern.test(id)) return;
  const selected = await db.runTransaction(async tx => {
    const event = await resolveEvent(db.collection("events").doc(id), tx);
    if (!event.exists || event.get("directoryPublished") !== true || event.get("listingStatus") === "withdrawn") return;
    const ids = eventIds(event);
    const tips: DocumentSnapshot[] = [];
    for (let i = 0; i < ids.length; i += 30) {
      const found = await tx.get(db.collection("eventTips").where("eventId", "in", ids.slice(i, i + 30))
        .select("parseState", "status", "imageCount", "submittedBy", "mediaOrigin", "coverIndex"));
      tips.push(...found.docs);
    }
    for (const tip of tips.sort((a, b) => Number(b.get("imageCount") === 1) - Number(a.get("imageCount") === 1))) {
      const bytes = await savedFlyer(tx, tip);
      if (bytes) return { event, bytes };
    }
    return { event };
  }, { readOnly: true });
  if (!selected) return;
  const { event, bytes } = selected;
  if (bytes) return { bytes, kind: "source-flyer" };
  const reports = Object.values(event.get("eventEvidence") || {}) as Listing[];
  for (const report of reports.filter(r => r.status !== "withdrawn").sort((a, b) => b.priority - a.priority)) {
    const url = calendarImage(report);
    if (!url) continue;
    try { return { bytes: await downloadFlyer(url), kind: "source-photo" }; }
    catch { /* Try another credited source before rendering a dated cover. */ }
  }
  return { bytes: await listingCover(event), kind: "listing-cover" };
}
