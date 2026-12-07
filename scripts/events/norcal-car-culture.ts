import { Temporal } from "@js-temporal/polyfill";
import type { Firestore } from "firebase-admin/firestore";
import { DomUtils, parseDocument } from "htmlparser2";
import { categoryFor, digest, listingExpiry, localInstant, nextMidnight, type Listing } from "../../src/lib/server/events/model";
import { inRegion, type EventRegion } from "../../src/lib/event-region";
import { readFeed, type Harvest, type Reader, type Window } from "./feeds";

export const norCalFeed = "norcal-car-culture";
const origin = "https://norcalcarculture.com";
const zone = "America/Los_Angeles";
const months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2000, i, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" }));
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const clock = String.raw`(?:\d{1,2}(?::[0-5]\d)?\s*(?:am|pm)|noon|midnight)`;
const hours = new RegExp(String.raw`\b(?:from|at|starts?(?:\s+at)?)\s+(${clock})\b(?:\s*(?:to|until|through|[-–—])\s*(${clock})\b)?`, "i");
const dateline = /^([a-z]+)\s+(\d{1,2})(?:\s*[-–—]\s*(?:([a-z]+)\s+)?(\d{1,2}))?\s*[-–—]\s*([^:]+):\s*(.+)$/i;
const dateConflict = "The date printed in the calendar disagrees with the weekday in the announcement.";
type NorCalHarvest = Harvest & { holds: Map<string, string> };

function clean(value: string) {
  return value.replace(/â€“|â€”/g, "–").replace(/â€™/g, "’").replace(/Â(?=\s|$)/g, "")
    .replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function localClock(value: string) {
  const lower = value.toLowerCase();
  if (lower === "noon") return "12:00";
  if (lower === "midnight") return "00:00";
  const match = /^(\d{1,2})(?::(\d{2}))?\s*([ap])m$/.exec(lower);
  if (!match || +match[1] < 1 || +match[1] > 12) return;
  const hour = +match[1] % 12 + (match[3] === "p" ? 12 : 0);
  return String(hour).padStart(2, "0") + ":" + (match[2] || "00");
}

function normalizeTitle(title: string) {
  return title.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[’']/g, "").replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/^the /, "");
}

function parseRow(line: string, month: Temporal.PlainYearMonth, source: Listing["source"]) {
  const parts = dateline.exec(line);
  if (!parts || parts[1].toLowerCase() !== months[month.month - 1].toLowerCase()) return;
  const [, , first, endMonthName, last, city, announcement] = parts;
  const detail = /^(.+?)\s+(?:is|are|will be|takes? place|runs?)\s+(.+)$/i.exec(announcement);
  if (!detail || /\b(?:members?[- ]only|invite[- ]only|private event)\b/i.test(announcement)) return;
  const title = detail[1].replace(/^The\s+/i, "").trim();
  if (/\b(?:motorcycle|motorbike|bicycle|bike night)\b/i.test(title) && !/\b(?:cars?|autos?|trucks?|hot rods?)\b/i.test(title)) return;
  const endMonth = endMonthName ? months.findIndex(m => m.toLowerCase() === endMonthName.toLowerCase()) + 1 : month.month;
  if (!endMonth) return;
  const startDay = Temporal.PlainDate.from({ year: month.year, month: month.month, day: +first }, { overflow: "reject" });
  const endDay = Temporal.PlainDate.from({ year: month.year + Number(endMonth < month.month), month: endMonth, day: +(last || first) }, { overflow: "reject" });
  if (Temporal.PlainDate.compare(startDay, endDay) > 0) return;
  const schedule = detail[2];
  const times = hours.exec(schedule);
  const start = times && localClock(times[1]), end = times?.[2] && localClock(times[2]);
  // One printed hour on a multi-day row gives no closing time on the final day.
  const timed = Boolean(start && (startDay.equals(endDay) || end));
  const date = localInstant(startDay.toString(), timed ? start! : "00:00", zone);
  let endDate = timed ? date : nextMidnight(endDay.toString(), zone);
  if (timed && end) endDate = localInstant((startDay.equals(endDay) && end < start! ? endDay.add({ days: 1 }) : endDay).toString(), end, zone);
  const venueText = times ? schedule.slice(times.index + times[0].length) : schedule;
  const venue = /\b(?:at|in)\s+(?:the\s+)?(.+?)\s*[.!]?$/i.exec(venueText)?.[1] || "";
  const listing: Listing = { feed: norCalFeed, externalId: digest(startDay.toString(), normalizeTitle(city), normalizeTitle(title)),
    source, priority: 8, title, date, endDate, timeZone: zone, timePrecision: timed ? "time" : "day",
    city: city.trim(), state: "CA", address: venue.replace(/\.\s+(?=\d+\s+\S)/g, ", ").replace(/[\s.]+$/, ""), organizer: "", description: "", category: categoryFor(title),
    status: /\b(?:cancell?ed|postponed)\b/i.test(announcement) ? "cancelled" : "scheduled" };
  const rule = /\b(?:(first|second|third|fourth|fifth|last|[1-5](?:st|nd|rd|th))\s+)?(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/i.exec(schedule);
  const ordinal = rule?.[1]?.toLowerCase();
  const weeks = ["first", "second", "third", "fourth", "fifth"];
  const week = Math.floor((startDay.day - 1) / 7);
  const wrongWeek = ordinal === "last" ? startDay.day + 7 <= startDay.daysInMonth :
    ordinal && ordinal !== weeks[week] && parseInt(ordinal, 10) !== week + 1;
  const wrongDay = rule && rule[2].toLowerCase() !== weekdays[startDay.dayOfWeek - 1].toLowerCase();
  return { listing, hold: wrongDay || wrongWeek ? dateConflict : "" };
}

const localDay = (date: Date) => Temporal.Instant.fromEpochMilliseconds(date.getTime()).toZonedDateTimeISO(zone).toPlainDate();

// WordPress's article RSS carries editorials. Its pages endpoint returns the publisher's
// dated monthly calendars together in one request, including months as they are released.
export async function readNorCal(window: Window, read: Reader = readFeed): Promise<NorCalHarvest> {
  const requested = new Map<string, Temporal.PlainYearMonth>();
  const final = localDay(window.to).toPlainYearMonth();
  for (let month = localDay(window.from).toPlainYearMonth().subtract({ months: 1 }); Temporal.PlainYearMonth.compare(month, final) <= 0; month = month.add({ months: 1 })) {
    requested.set(months[month.month - 1].toLowerCase() + "-" + month.year, month);
  }
  const url = new URL("/wp-json/wp/v2/pages", origin);
  url.search = new URLSearchParams({ slug: [...requested.keys()].join(","), per_page: String(requested.size), _fields: "slug,link,content" }).toString();
  // The publisher requests a 30-second crawl delay. Retry on the next scheduled scan.
  const pages = JSON.parse(await read(url, undefined, 1));
  if (!Array.isArray(pages)) throw new Error("Invalid NorCal Car Culture calendar response");
  const events = new Map<string, Listing>(), holds = new Map<string, string>(), coverage: Window[] = [];
  let skipped = 0;
  for (const page of pages) {
    const month = requested.get(page?.slug);
    if (!month || page.link !== origin + "/" + page.slug + "/" || typeof page.content?.rendered !== "string" || page.content.protected) {
      throw new Error("Unrecognized NorCal Car Culture month");
    }
    const doc = parseDocument(page.content.rendered.replace(/<br\b[^>]*>/gi, "\n"));
    let dated = 0, unmapped = 0;
    for (const paragraph of DomUtils.getElementsByTagName("p", doc.children)) {
      const lines = DomUtils.textContent(paragraph).split(/\n(?=\s*[a-z]+\s+\d)/i).map(clean);
      const photos = DomUtils.getElementsByTagName("img", paragraph.children);
      for (const line of lines) {
        if (!/^[a-z]+\s+\d/i.test(line)) continue;
        dated++;
        let row;
        try { row = parseRow(line, month, { name: "NorCal Car Culture", url: page.link }); }
        catch (error) { if (!(error instanceof RangeError)) throw error; }
        if (!row) { skipped++; unmapped++; continue; }
        const { listing, hold } = row;
        if (Date.parse(listing.date) > +window.to || listingExpiry(listing) < window.from) continue;
        if (lines.length === 1 && photos.length === 1) {
          const raw = photos[0].attribs.src;
          if (raw && URL.canParse(raw, origin)) {
            const photo = new URL(raw, origin);
            if (photo.origin === origin && photo.pathname.startsWith("/wp-content/uploads/")) listing.image = photo.href;
          }
        }
        const other = events.get(listing.externalId);
        if (other && (other.date !== listing.date || other.address !== listing.address || other.endDate !== listing.endDate)) {
          holds.set(listing.externalId, "The calendar gives conflicting times or addresses for this occurrence.");
        }
        events.set(listing.externalId, listing);
        if (hold) holds.set(listing.externalId, hold);
      }
    }
    if (!dated) throw new Error("NorCal Car Culture's published month has no recognizable dates: " + page.slug);
    if (!unmapped) {
      const first = localInstant(month.toPlainDate({ day: 1 }).toString(), "00:00", zone);
      const next = localInstant(month.add({ months: 1 }).toPlainDate({ day: 1 }).toString(), "00:00", zone);
      coverage.push({ from: new Date(Math.max(+window.from, Date.parse(first))), to: new Date(Math.min(+window.to, Date.parse(next) - 1)) });
    }
  }
  return { events: [...events.values()], skipped, holds, coverage: coverage.filter(x => x.from <= x.to) };
}

// Compare dated calendar rows with reviewed flyers before publication. Recurring calendars
// sometimes retain an old address for a special edition of a named meet.
export function conflictingVenue(calendar: Listing, flyer: Listing) {
  if (calendar.date !== flyer.date || calendar.state !== flyer.state || calendar.timePrecision !== "time" || flyer.timePrecision !== "time") return false;
  const name = (title: string) => normalizeTitle(title.split(/\s+[–—-]\s+/)[0]);
  const words = name(calendar.title);
  if (words !== name(flyer.title) || !words.split(" ").some(word => !/^(?:a|and|car[s]?|coffee|morning|get|together|meet(?:up)?|show|cruise|in|auto|club|sunday|saturday)$/.test(word))) return false;
  const number = (address: string) => /(?:^|[,.]\s*)(\d+)\s+\S/.exec(address)?.[1];
  const street = number(calendar.address), other = number(flyer.address);
  return Boolean(street && other && street !== other);
}

export async function checkNorCalVenues(harvest: NorCalHarvest, db: Firestore, region: EventRegion) {
  const events = harvest.events.filter(e => e.status === "scheduled" && e.timePrecision === "time" && inRegion(region, e.city, e.state));
  const instants = [...new Set(events.map(e => e.date))];
  for (let i = 0; i < instants.length; i += 30) {
    const tips = await db.collection("eventTips").where("listing.date", "in", instants.slice(i, i + 30))
      .select("listing", "kind", "submittedBy", "status", "parseState").get();
    const flyers = tips.docs.filter(d => d.get("kind") === "flyer" && d.get("parseState") === "ready" &&
      (d.get("status") === "published" || (d.get("status") === "pending" && String(d.get("submittedBy")).startsWith("feed:"))))
      .map(d => d.get("listing") as Listing);
    for (const event of events) if (flyers.some(f => f.status === "scheduled" && conflictingVenue(event, f))) {
      harvest.holds.set(event.externalId, "The calendar address conflicts with a dated flyer for the same meet.");
    }
  }
}
