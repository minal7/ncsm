import type { CarEvent, EventCategory } from "@/types";

export const states: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California",
  CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida",
  GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri",
  MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio",
  OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
  SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont",
  VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  AS: "American Samoa", GU: "Guam", MP: "Northern Mariana Islands", PR: "Puerto Rico", VI: "U.S. Virgin Islands",
};

export const eventCategories: Record<EventCategory, string> = {
  "car-show": "Car show", "cars-and-coffee": "Cars & Coffee", "track-day": "Track day",
  cruise: "Cruise", auction: "Auction", "swap-meet": "Swap meet", drift: "Drift",
  "drag-race": "Drag race", rally: "Rally", meetup: "Meetup",
};

export function stateCode(value: string): string | undefined {
  const key = value.trim().toUpperCase();
  if (Object.hasOwn(states, key)) return key;
  return Object.keys(states).find((code) => states[code].toUpperCase() === key);
}

// Match the city and state supplied in a US address.
export function usPlace(address: string) {
  const parts = address.replace(/[()\n]/g, ",").split(",").map(p => p.trim()).filter(Boolean);
  for (let i = parts.length - 1; i >= 1; i--) {
    const possibleState = parts[i].replace(/\s*\b\d{5}(-\d{4})?\b.*$/, "").trim();
    const state = stateCode(possibleState);
    if (state && !/^\d/.test(parts[i - 1])) return { city: parts[i - 1], state };
  }
}

const unpublishedPlace = /^(?:(?:location|venue|address)\s+)?(?:tba|tbd|to be (?:announced|determined|confirmed)|undisclosed|unknown|dm for (?:location|address))$/i;

function mapPlaceText(value: string) {
  const text = value.trim();
  return unpublishedPlace.test(text) ? "" : text;
}

function eventCoordinates(value: unknown) {
  if (!value || typeof value !== "object" || !("lat" in value) || !("lng" in value)) return;
  const { lat, lng } = value;
  if (typeof lat === "number" && Math.abs(lat) <= 90 && typeof lng === "number" && Math.abs(lng) <= 180) {
    return { lat, lng };
  }
}

export function eventMapLocation(event: Pick<CarEvent, "address" | "location" | "coordinates">) {
  const listedLocation = event.address.trim() || event.location.trim();
  if (/^(?:virtual|online)(?: event)?$/i.test(listedLocation)) {
    return { query: "", label: listedLocation, areaOnly: false };
  }
  const address = mapPlaceText(event.address);
  const area = mapPlaceText(event.location);
  const addressPlace = usPlace(address);
  let label = address || area;
  if (address && area && !addressPlace) {
    const parts = address.split(",").map(part => part.trim().toLowerCase());
    const missing = area.split(",")
      .map(part => part.trim())
      .filter(part => part && !parts.includes(part.toLowerCase()));
    label = [address, ...missing].join(", ");
  }
  const place = addressPlace || usPlace(label);
  const cityOnly = place
    ? label.split(",")[0].trim().toLowerCase() === place.city.toLowerCase()
    : !address || address === area;
  const point = eventCoordinates(event.coordinates);
  const query = point ? `${point.lat},${point.lng}` : label;
  return { query, label: label || query || listedLocation, areaOnly: !point && cityOnly };
}

export function sourceUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 2048) return;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && url.hostname.includes(".") && !url.username && !url.password) return url.href;
  } catch { /* An incomplete link cannot be published. */ }
}

export type EventSourceLink = { name: string; url: string; creditUrl?: string };

export function eventDate(event: CarEvent, options: Intl.DateTimeFormatOptions, value = event.date) {
  return value.toLocaleString("en-US", { ...options, timeZone: event.timeZone });
}

export function eventDateRange(event: CarEvent) {
  const day = { weekday: "long", month: "long", day: "numeric", year: "numeric" } as const;
  const start = eventDate(event, day);
  if (!event.endDate) return start;
  const end = event.timePrecision === "all-day" || event.timePrecision === "day"
    ? new Date(Math.max(event.date.getTime(), event.endDate.getTime() - 1)) : event.endDate;
  const last = eventDate(event, day, end);
  return start === last ? start : start + " – " + last;
}

export function eventTime(event: CarEvent) {
  if (event.timePrecision === "day") return "Time to be announced";
  if (event.timePrecision === "all-day") return "All day";
  const options: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
  const end = event.endDate;
  if (!end || end.getTime() === event.date.getTime()) {
    return eventDate(event, { ...options, timeZoneName: event.timeZone ? "short" : undefined });
  }
  const day = { month: "short", day: "numeric" } as const;
  const multiDay = eventDate(event, day) !== eventDate(event, day, end);
  return eventDate(event, options) + " – " + eventDate(event, {
    ...(multiDay ? day : {}), ...options, timeZoneName: event.timeZone ? "short" : undefined,
  }, end);
}

export function eventEnded(event: CarEvent, now = new Date()) {
  if (event.timePrecision === "time" && event.timeZone && event.date.getTime() === event.endDate?.getTime()) {
    const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: event.timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    return event.date < now && localDay.format(event.date) !== localDay.format(now);
  }
  return (event.endDate ?? event.date) < now;
}

export type EventTip = { id: string; url: string; notes: string; sourceName: string };
export type ReviewItem = EventTip & {
  revision: string; reason: string; parseState: string; imageCount: number; occurrence: string; priority: number;
  listing: (Pick<CarEvent, "title" | "image" | "location" | "address" | "timePrecision" | "timeZone" | "category" | "organizer" | "description"> & {
    date: string; endDate: string;
  }) | null;
};

export function directoryFields(data: Record<string, unknown>): Partial<CarEvent> {
  const sources: EventSourceLink[] = [];
  if (Array.isArray(data.sources)) for (const link of data.sources) {
    if (!link || typeof link.name !== "string") continue;
    const url = sourceUrl(link.url);
    if (url || link.url === "") sources.push({ name: link.name, url: url || "", creditUrl: sourceUrl(link.creditUrl) });
  }
  return {
    coordinates: eventCoordinates(data.coordinates),
    state: typeof data.state === "string" ? data.state : undefined,
    timeZone: typeof data.timeZone === "string" ? data.timeZone : undefined,
    timePrecision: data.timePrecision === "all-day" || data.timePrecision === "day" || data.timePrecision === "time" ? data.timePrecision : undefined,
    listingStatus: data.listingStatus === "cancelled" || data.listingStatus === "withdrawn" || data.listingStatus === "scheduled" ? data.listingStatus : undefined,
    sources,
  };
}
