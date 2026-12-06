import { createHash } from "node:crypto";
import { Temporal } from "@js-temporal/polyfill";
import { sourceUrl, stateCode, type EventSourceLink } from "@/lib/event-directory";
import type { EventCategory } from "@/types";

export type Listing = {
  feed: string; externalId: string; source: EventSourceLink; priority: number;
  title: string; image?: string; imageSource?: EventSourceLink; date: string; endDate: string; timeZone: string;
  timePrecision: "time" | "all-day" | "day"; city: string; state: string; address: string;
  organizer: string; category: EventCategory; description: string;
  status: "scheduled" | "cancelled" | "withdrawn";
};

export function digest(...parts: string[]) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

function normalized(text: string) {
  return text.normalize("NFKD").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
}

// Match independently published listings only when their title, place and occurrence agree.
export function matchKey(listing: Listing) {
  if (!listing.address) return null;
  // A street number and street name distinguish generic meets in the same city.
  // Feeds often differ only in suffix spelling, venue prefix, ZIP or country.
  const parts = listing.address.split(",").map(p => p.trim());
  const street = parts.find(p => /^\d+\s+/.test(p));
  const venue = (street || parts[0]).toLowerCase().replace(/\b(avenue|boulevard|drive|lane|road|street|way|parkway|court|highway)\b/g,
    word => ({ avenue: "ave", boulevard: "blvd", drive: "dr", lane: "ln", road: "rd", street: "st", way: "wy", parkway: "pkwy", court: "ct", highway: "hwy" })[word] || word);
  if (!venue || normalized(venue) === normalized(listing.city)) return null;
  return digest(normalized(listing.title), listing.date, listing.state, normalized(listing.city), normalized(venue));
}

export function localInstant(day: string, time: string, zone: string) {
  return Temporal.PlainDateTime.from(day + "T" + time).toZonedDateTime(zone, { disambiguation: "reject" })
    .toInstant().toString({ smallestUnit: "millisecond" });
}

export function nextMidnight(day: string, zone: string) {
  return localInstant(Temporal.PlainDate.from(day).add({ days: 1 }).toString(), "00:00", zone);
}

// When a host only gives a start time, keep the meet discoverable on its local date.
// The detail page continues to show only the announced time.
export function listingExpiry(listing: Pick<Listing, "date" | "endDate" | "timeZone" | "timePrecision">) {
  if (listing.timePrecision === "time" && listing.date === listing.endDate) {
    const localDay = Temporal.Instant.from(listing.date).toZonedDateTimeISO(listing.timeZone).toPlainDate();
    return new Date(nextMidnight(localDay.toString(), listing.timeZone));
  }
  return new Date(listing.endDate);
}

export function categoryFor(title: string): EventCategory {
  if (/coffee|caffeine/i.test(title)) return "cars-and-coffee";
  if (/swap|parts (meet|market)|flea market/i.test(title)) return "swap-meet";
  if (/drift/i.test(title)) return "drift";
  if (/drag (rac|strip)|nhra/i.test(title)) return "drag-race";
  if (/rally|rallies/i.test(title)) return "rally";
  if (/autocross|race|racing|track|hpde|time trial|driving school/i.test(title)) return "track-day";
  if (/cruis|drive|tour\b|poker run/i.test(title)) return "cruise";
  if (/auction/i.test(title)) return "auction";
  if (/show|concours|exposition|festival|nationals|motorama/i.test(title)) return "car-show";
  return "meetup";
}

export function validListing(listing: Listing) {
  return Boolean(listing.externalId && listing.title.trim() && listing.city.trim() && stateCode(listing.state)
    && (sourceUrl(listing.source.url) || (listing.feed === "reviewed" && listing.source.url === "")) && Number.isFinite(Date.parse(listing.date))
    && Date.parse(listing.endDate) >= Date.parse(listing.date) && validZone(listing.timeZone));
}

export function validZone(zone: string) {
  if (!zone || zone.length > 80) return false;
  try { new Intl.DateTimeFormat("en", { timeZone: zone }); return true; }
  catch { return false; }
}

// Match a US city and state in an address. Do not guess the state from the club's headquarters.
export function usPlace(address: string) {
  const parts = address.replace(/[()\n]/g, ",").split(",").map(p => p.trim()).filter(Boolean);
  for (let i = parts.length - 1; i >= 1; i--) {
    const possibleState = parts[i].replace(/\s*\b\d{5}(-\d{4})?\b.*$/, "").trim();
    const state = stateCode(possibleState);
    if (state && !/^\d/.test(parts[i - 1])) return { city: parts[i - 1], state };
  }
}
