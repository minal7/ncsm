import ical from "node-ical";
import { decode } from "html-entities";
import { Temporal } from "@js-temporal/polyfill";
import { sourceUrl, stateCode, states } from "../../src/lib/event-directory";
import { categoryFor, listingExpiry, localInstant, nextMidnight, usPlace, validListing, type Listing } from "../../src/lib/server/events/model";

export type Club = { id: string; name: string; kind: string; url: string; calendar: string; timeZone?: string; automotiveOnly?: boolean };
export type Window = { from: Date; to: Date };
export type Harvest = { events: Listing[]; skipped: number; holds?: Map<string, string>; coverage?: Window[] };
export type Reader = (url: URL, headers?: Record<string, string>, attempts?: 1 | 3) => Promise<string>;
export class FeedHttpError extends Error {
  constructor(host: string, readonly status: number, readonly retryAfterMs: number) {
    super(host + " returned HTTP " + status);
  }
}

// All fetched URLs originate in operator configuration or a fixed API origin. Member tips are never fetched.
export const readFeed: Reader = async (url, headers, attempts = 3) => {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const response = await fetch(url, { headers: { "User-Agent": "NCSM-Events/1.0", ...headers },
      redirect: headers?.Authorization ? "error" : "follow", signal: AbortSignal.timeout(25_000) });
    if (response.ok) {
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      if (!response.body) throw new Error("Empty response from " + url.host);
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        bytes += chunk.length;
        if (bytes > 8_000_000) throw new Error("Feed exceeded 8 MB at " + url.host);
        chunks.push(chunk);
      }
      return Buffer.concat(chunks).toString("utf8");
    }
    await response.body?.cancel();
    const retryAfter = response.headers.get("retry-after");
    const delay = retryAfter ? Number(retryAfter) * 1000 || Date.parse(retryAfter) - Date.now() : 500 * 2 ** attempt;
    if (attempt + 1 === attempts || ![429, 502, 503, 504].includes(response.status) || !Number.isFinite(delay) || delay > 10_000) {
      throw new FeedHttpError(url.host, response.status, retryAfter && Number.isFinite(delay) ? Math.max(0, delay) : 0);
    }
    await new Promise(resolve => setTimeout(resolve, Math.max(delay, 100)));
  }
  throw new Error("Feed request failed");
};

function field(value: unknown) {
  return typeof value === "string" ? decode(value.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim() : "";
}
function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function outsideClubDirectory(title: string, description: string) {
  if (/\b(board (?:of directors )?meeting|virtual meeting|zoom meeting|webinar|sim racing|iracing|(?:cycling|bicycle) (?:ride|tour))\b/i.test(title)) return true;
  if (/\b(?:invitation|invite)[ -]only\b/i.test(title + " " + description)) return true;
  return /\b(?:ride|riding)\b/i.test(title) && /\b(?:cyclists?|bicyclists?|cycling|spandex)\b/i.test(description);
}
function inWindow(event: Listing, window: Window) {
  return Date.parse(event.date) <= window.to.getTime() && listingExpiry(event) >= window.from;
}
function append(harvest: Harvest, listing: Listing | null, window: Window) {
  if (!listing || !validListing(listing)) harvest.skipped++;
  else if (inWindow(listing, window)) harvest.events.push(listing);
}

export function tribeListing(club: Club, row: Record<string, unknown>): Listing | null {
  const venue = object(row.venue);
  const country = field(venue.country);
  const title = field(row.title);
  if ((country && !/^(united states(?: of america)?|usa?|u\.s\.a?\.?)$/i.test(country)) ||
      row.is_virtual || row.hide_from_listings || outsideClubDirectory(title + " " + field(venue.venue), field(row.description))) return null;
  const description = decode(String(row.description ?? "").replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^>]*>/g, ""));
  const locationLine = description.match(/\bLocation:\s*([^\n]+?)(?:\.\s|\n|$)/i)?.[1]?.trim() ?? "";
  const fallback = usPlace(locationLine) || usPlace(field(venue.venue));
  const state = stateCode(field(venue.stateprovince) || field(venue.state)) || fallback?.state;
  const city = field(venue.city) || fallback?.city;
  const url = sourceUrl(row.url);
  const zone = field(row.timezone);
  if (!city || !state || !url || !row.id || !zone) return null;
  const start = field(row.utc_start_date), end = field(row.utc_end_date);
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(start)) return null;
  const date = new Date(start.replace(" ", "T") + "Z").toISOString();
  const endDate = row.all_day ? nextMidnight(field(row.end_date).slice(0, 10), zone)
    : end ? new Date(end.replace(" ", "T") + "Z").toISOString() : date;
  const organizer = Array.isArray(row.organizer) ? field(object(row.organizer[0]).organizer) : "";
  const status = field(row.event_status || object(row.status_details).status || row.tribe_events_status);
  return { feed: club.id, externalId: String(row.id), source: { name: club.name, url }, priority: 20,
    title, date, endDate, timeZone: zone, timePrecision: row.all_day ? "all-day" : "time",
    city, state, address: [field(venue.address), city, state].filter(Boolean).join(", "),
    organizer, category: categoryFor(title), description: "", status: /cancel|postpon/i.test(status + " " + title) ? "cancelled" : "scheduled",
    ...(!field(venue.address) ? { address: locationLine || field(venue.venue) } : {}),
  };
}

export async function readTribe(club: Club, window: Window, read: Reader = readFeed) {
  const result: Harvest = { events: [], skipped: 0 };
  const url = new URL(club.url);
  url.searchParams.set("per_page", "50");
  url.searchParams.set("start_date", window.from.toISOString().slice(0, 10));
  url.searchParams.set("end_date", window.to.toISOString().slice(0, 10));
  for (let page = 1; page <= 100; page++) {
    url.searchParams.set("page", String(page));
    const body = JSON.parse(await read(url));
    if (!Array.isArray(body.events) || !Number.isInteger(body.total_pages) || body.total_pages < 0) throw new Error("Invalid club calendar response");
    for (const record of body.events) {
      append(result, tribeListing(club, object(record)), window);
    }
    if (page >= body.total_pages) return result;
  }
  throw new Error("Calendar exceeds 100 pages. Narrow the import window.");
}

function calendarDay(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}
function calendarValue(value: unknown) {
  return field(typeof value === "string" ? value : object(value).val);
}

export async function readIcal(club: Club, window: Window, read: Reader = readFeed) {
  const body = await read(new URL(club.url));
  if (!/^BEGIN:VCALENDAR\s*$/im.test(body) || !/^END:VCALENDAR\s*$/im.test(body)) throw new Error("Incomplete iCalendar feed");
  const calendar = ical.sync.parseICS(body);
  const result: Harvest = { events: [], skipped: 0 };
  for (const event of Object.values(calendar)) {
    if (event?.type !== "VEVENT" || !event.uid || !event.start || (event.class && event.class !== "PUBLIC")) continue;
    for (const instance of ical.expandRecurringEvent(event, { ...window, expandOngoing: true })) {
      const item = instance.event;
      const title = calendarValue(instance.summary);
      const location = calendarValue(item.location ?? event.location);
      const place = usPlace(location);
      if (club.automotiveOnly && (!/cars?\s*(?:and|&|\+)\s*coffee|car (?:show|meet|cruise)|autocross|auto[- ]?x|track day|driver education|concours|driving tour|scenic drive|rally|morning shift|motorsport|swap meet/i.test(title) ||
        /\b(?:registration (?:opens?|deadline)|register for|sign[ -]?ups? open|members?[- ]only)\b/i.test(title + " " + calendarValue(item.description ?? event.description).slice(0, 160)))) { result.skipped++; continue; }
      if (!place || outsideClubDirectory(title, calendarValue(item.description ?? event.description)) || (item.class && item.class !== "PUBLIC")) { result.skipped++; continue; }
      const zone = item.start?.tz && item.start.tz !== "Etc/UTC" && item.start.tz !== "UTC" ? item.start.tz : club.timeZone || "UTC";
      const instant = (value: Date) => instance.isFullDay ? localInstant(calendarDay(value), "00:00", zone) : value.toISOString();
      const date = instant(instance.start), endDate = instant(instance.end);
      const anchor = item.recurrenceid ?? instance.start;
      const externalId = event.rrule ? event.uid + "/" + (instance.isFullDay ? calendarDay(anchor) : anchor.toISOString()) : event.uid;
      const url = sourceUrl(item.url) || sourceUrl(event.url) || club.calendar;
      append(result, { feed: club.id, externalId, source: { name: club.name, url }, priority: 20,
        title, date, endDate, timeZone: zone, timePrecision: instance.isFullDay ? "all-day" : "time",
        ...place, address: location, organizer: club.name, category: categoryFor(title), description: "",
        status: /\b(cancelled|canceled|postponed)\b/i.test(title) || item.status === "CANCELLED" || event.status === "CANCELLED" ? "cancelled" : "scheduled" }, window);
    }
  }
  return result;
}

export async function readRyvve(state: string, window: Window, read: Reader = readFeed) {
  const result: Harvest = { events: [], skipped: 0 };
  const slug = states[state].toLowerCase().replaceAll(" ", "-");
  for (const when of ["this-weekend", "next-weekend"]) {
    const url = new URL("https://www.ryvve.app/feeds/weekend/state/" + slug + ".json");
    url.searchParams.set("when", when);
    url.searchParams.set("limit", "100");
    const data = JSON.parse(await read(url));
    const creditUrl = sourceUrl(data.credit?.url);
    if (data.place?.slug !== slug || !creditUrl || !Array.isArray(data.events)) throw new Error("Invalid statewide weekend feed");
    for (const event of [...data.events, ...(Array.isArray(data.comingUp) ? data.comingUp : [])]) {
      const link = sourceUrl(event.url), zone = field(event.timezone);
      const start = Date.parse(event.startAt);
      if (!event.id || stateCode(field(event.state)) !== state || !link || !Number.isFinite(start) || !zone) { result.skipped++; continue; }
      const localDay = Temporal.Instant.fromEpochMilliseconds(start).toZonedDateTimeISO(zone).toPlainDate().toString();
      const date = event.timeListed === false ? localInstant(localDay, "00:00", zone) : new Date(start).toISOString();
      const endDate = event.endAt ? new Date(event.endAt).toISOString() : event.timeListed === false ? nextMidnight(localDay, zone) : date;
      const title = field(event.title);
      append(result, { feed: "ryvve-" + state.toLowerCase(), externalId: String(event.id) + (event.recurring ? "/" + localDay : ""),
        ...(sourceUrl(event.imageUrl) ? { image: sourceUrl(event.imageUrl) } : {}),
        source: { name: "Ryvve", url: link, creditUrl }, priority: 10, title, date, endDate, timeZone: zone,
        timePrecision: event.timeListed === false ? "day" : "time", city: field(event.city), state, address: field(event.address || event.where),
        organizer: field(event.host?.name), category: categoryFor(title), description: field(event.summary).slice(0, 350), status: "scheduled" }, window);
    }
  }
  return result;
}

// Squarespace supplies announced future dates in "upcoming". Its nextPage in this view pages through the archive.
export async function readSquarespace(club: Club, window: Window, read: Reader = readFeed) {
  const body = JSON.parse(await read(new URL(club.url)));
  if (!Array.isArray(body.upcoming)) throw new Error("Invalid organizer calendar response");
  const result: Harvest = { events: [], skipped: 0 };
  for (const row of body.upcoming) {
    const venue = object(row.location);
    const country = field(venue.addressCountry);
    const place = usPlace(field(venue.addressLine2));
    const title = field(row.title);
    if (!place || (country && !/^(?:us|usa|united states)$/i.test(country)) || !row.id || !row.fullUrl || !Number.isFinite(row.startDate) || outsideClubDirectory(title, field(row.excerpt))) {
      result.skipped++;
      continue;
    }
    const date = new Date(Math.floor(row.startDate / 1000) * 1000).toISOString();
    const url = new URL(row.fullUrl, club.calendar);
    const endDate = Number.isFinite(row.endDate) ? new Date(Math.floor(row.endDate / 1000) * 1000).toISOString() : date;
    append(result, { feed: club.id, externalId: String(row.id), source: { name: club.name, url: url.href },
      ...(sourceUrl(row.assetUrl) ? { image: sourceUrl(row.assetUrl) } : {}),
      priority: 20, title, date, endDate, timeZone: body.website?.timeZone || club.timeZone, timePrecision: row.structuredContent?.allDay ? "all-day" : "time",
      ...place, address: [field(venue.addressLine1), place.city, place.state].filter(Boolean).join(", "),
      organizer: club.name, category: categoryFor([title, ...(row.categories ?? [])].join(" ")), description: "",
      status: /cancelled|canceled|postponed/i.test(title) ? "cancelled" : "scheduled" }, window);
  }
  return result;
}
