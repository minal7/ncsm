import { Temporal } from "@js-temporal/polyfill";
import { DomUtils, parseDocument } from "htmlparser2";
import { localInstant, type Listing } from "../../src/lib/server/events/model";
import { readFeed, type Reader, type Window } from "./feeds";

export const peninsulaFeed = "cars-coffee-peninsula";
const url = "https://breakerscaferedwoodcity.com/events.html";
const zone = "America/Los_Angeles";
const monthNames = Array.from({ length: 12 }, (_, index) => new Date(Date.UTC(2000, index, 1))
  .toLocaleString("en-US", { month: "long", timeZone: "UTC" }));

// The venue prints month/day pairs and a weekday rule for the same calendar year.
// Match both before using a year. Never project the recurrence past the dates displayed.
export async function readPeninsula(window: Window, read: Reader = readFeed) {
  const doc = parseDocument(await read(new URL(url)));
  const elements = (tag: string) => DomUtils.getElementsByTagName(tag, doc.children);
  const title = DomUtils.textContent(elements("h1")[0] || []).trim();
  const photo = elements("img").find(el => /cars (?:and coffee|gathered)|cars, hot rods/i.test(el.attribs.alt || ""));
  const image = photo?.attribs.src && new URL(photo.attribs.src, url);
  const script = elements("script").find(el => el.attribs.type === "application/ld+json" && DomUtils.textContent(el).includes("CafeOrCoffeeShop"));
  const venue = script && JSON.parse(DomUtils.textContent(script));
  const address = venue?.address;
  const times = elements("p").map(el => DomUtils.textContent(el).trim())
    .map(line => /^Every 2nd Sunday\s*·\s*(\d{1,2}):(\d{2})\s*(AM|PM)\s*[–—-]\s*(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(line)).find(Boolean);
  const dates = elements("div").flatMap(el => {
    if (el.children.length !== 1) return [];
    const match = /^(\w+)\s+(\d{1,2})$/.exec(DomUtils.textContent(el).trim());
    const month = match ? monthNames.indexOf(match[1]) + 1 : 0;
    return month && match ? [{ month, day: Number(match[2]) }] : [];
  });
  if (!title || address?.addressCountry !== "US" || !address.streetAddress || !address.addressLocality ||
      !address.addressRegion || !times || !dates.length) throw new Error("The venue calendar format has changed");
  const clock = (h: string, m: string, period: string) => String(Number(h) % 12 + (period.toUpperCase() === "PM" ? 12 : 0)).padStart(2, "0") + ":" + m;
  const start = clock(times[1], times[2], times[3]), end = clock(times[4], times[5], times[6]);
  const events: Listing[] = [];
  for (let year = window.from.getUTCFullYear() - 1; year <= window.to.getUTCFullYear(); year++) {
    const days = dates.map(date => Temporal.PlainDate.from({ year, ...date }, { overflow: "reject" }));
    if (!days.every(day => day.dayOfWeek === 7 && day.day >= 8 && day.day <= 14)) continue;
    for (const day of days) {
      const date = localInstant(day.toString(), start, zone), endDate = localInstant(day.toString(), end, zone);
      if (Date.parse(endDate) < window.from.getTime() || Date.parse(date) > window.to.getTime()) continue;
      events.push({ feed: peninsulaFeed, externalId: day.toString(), priority: 20, source: { name: venue.name, url },
        ...(image && image.origin === new URL(url).origin ? { image: image.href } : {}),
        title, organizer: title, address: address.streetAddress, city: address.addressLocality, state: address.addressRegion,
        category: "cars-and-coffee", date, endDate, timeZone: zone, timePrecision: "time", status: "scheduled", description: "" });
    }
  }
  return { events, skipped: 0 };
}
