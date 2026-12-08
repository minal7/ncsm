import { createHash } from "node:crypto";
import { Temporal } from "@js-temporal/polyfill";
import { sourceUrl, stateCode, type EventSourceLink } from "@/lib/event-directory";
import type { EventCategory } from "@/types";

export { usPlace } from "@/lib/event-directory";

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

const streetWords: Record<string, string> = {
  avenue: "ave", boulevard: "blvd", drive: "dr", lane: "ln", road: "rd", street: "st", parkway: "pkwy",
  court: "ct", highway: "hwy", circle: "cir", terrace: "ter", place: "pl", trail: "trl", way: "way", wy: "way",
  north: "n", south: "s", east: "e", west: "w", northeast: "ne", northwest: "nw", southeast: "se", southwest: "sw",
  suite: "unit", ste: "unit", apartment: "unit", apt: "unit", rm: "room", bldg: "building",
};
const sublocation = /\b(?:unit|room|hall|lot|gate|building|entrance|level|paddock|garage)\s+(?:[a-z]|\d+[a-z0-9-]*|north|south|east|west)\b|\b(?:north|south|east|west)\s+(?:lot|gate|entrance|paddock|garage)\b/i;

function words(text: string) {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[.'’]/g, "")
    .replace(/&/g, " and ").replace(/#\s*(?=[a-z0-9])/g, " unit ").replace(/[^a-z0-9-]+/g, " ").trim();
}

// Exact start instant and a physical venue identify an occurrence across publishers.
// Keep units, gates and lots distinct. An unlisted hour never stands in for midnight.
export function matchKey(listing: Listing) {
  const city = words(listing.city), state = stateCode(listing.state);
  const instant = Date.parse(listing.date);
  if (!state || !Number.isFinite(instant)) return null;
  const parts = listing.address.split(/[,;\n]/).map(words).filter(Boolean);
  const street = parts.find(p => /^\d+[a-z]?(?:-\d+[a-z]?)?\s+[a-z0-9]/.test(p) && !/^\d{5}(?:-\d{4})?\s+(?:us|usa)$/.test(p));
  let location = "";
  let specific = Boolean(street);
  if (street) {
    let line = street.replace(/\s+(?:united states(?: of america)?|usa|us)$/, "").replace(/\s+\d{5}(?:-\d{4})?$/, "");
    for (const suffix of [words(listing.state), state.toLowerCase(), city]) {
      if (suffix && line.endsWith(" " + suffix)) line = line.slice(0, -suffix.length - 1);
    }
    location = line.split(" ").map(w => streetWords[w] ?? w).join(" ");
    // The venue publishes both addresses at https://edens.com/property/strawberry-village/.
    if (state === "CA" && city === "mill valley") location = location.replace(/^800 redwood hwy frontage rd\b/, "800 redwood hwy");
    const extra = parts.filter(p => p !== street && sublocation.test(p.replace(/\b(?:ste|suite|apt|apartment)\b/g, "unit")));
    for (const part of extra) location += " " + part.split(" ").map(w => streetWords[w] ?? w).join(" ");
  } else {
    const name = parts[0];
    const locality = name?.replace(/\s+\d{5}(?:-\d{4})?$/, "");
    if (!name || locality === city || locality === city + " " + state.toLowerCase() || locality === city + " " + words(listing.state) ||
      /^(?:bay area|tba|tbd|unknown|undisclosed|private|online|virtual|downtown|dm|location|address|to be)\b/.test(name)) return null;
    // A specific named park, venue or intersection is useful when the flyer has no number.
    // A city, chain name or an unspecified parking lot cannot identify a physical site.
    if (name.split(" ").length < 2 || /^(?:at |the )?(?:(?:main|public|local|mall|store|shopping center) )?(?:parking lot|parking garage|city center|city centre|town square|park|shopping center)$/.test(name)) return null;
    specific = /\b(?:park|plaza|fairgrounds|museum|raceway|racetrack|speedway|circuit|stadium|center|centre|village|brewery|brewing|winery|marina|fort|pier|pavilion|mall|square|field|beach|airfield)\b/.test(name) &&
      !/\b(?:near|around|somewhere|undisclosed|tba|tbd)\b/.test(name);
    let venue = name;
    const crossing = name.split(" and ").map(side => side.split(" ").map(w => streetWords[w] ?? w).join(" "));
    if (crossing.length === 2 && crossing.every(side => /\s(?:ave|blvd|ct|dr|hwy|ln|pkwy|rd|st|way)$/.test(side))) {
      specific = true;
      venue = crossing.sort().join(" and ");
    }
    location = [venue, ...parts.slice(1).filter(p => sublocation.test(p))].join(" ");
  }
  return digest("event-place-v2", state, city === "sf" && state === "CA" ? "san francisco" : city, location,
    new Date(instant).toISOString(), listing.timePrecision, specific && listing.timePrecision === "time" ? "" : words(listing.title));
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
