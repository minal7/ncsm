import { randomUUID } from "node:crypto";
import type { Firestore, QueryDocumentSnapshot } from "firebase-admin/firestore";
import { matchKey, type Listing } from "../../src/lib/server/events/model";

type Venue = Pick<Listing, "address" | "city" | "state">;
const fold = (s: string) => s.trim().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const streetOf = (address: string) => address.split(",").map(s => s.trim()).find(s => /^\d+\s+\S/.test(s));

async function locate(venue: Venue, read: typeof fetch) {
  const street = streetOf(venue.address);
  if (!street) return;
  const url = new URL("https://geocoding.geo.census.gov/geocoder/geographies/address");
  url.search = new URLSearchParams({ street, city: venue.city, state: venue.state, benchmark: "Public_AR_Current",
    vintage: "Current_Current", layers: "Incorporated Places", format: "json" }).toString();
  const response = await read(url, { redirect: "error", signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error("Census geocoder HTTP " + response.status);
  const matches = (await response.json()).result?.addressMatches;
  if (!Array.isArray(matches) || matches.length !== 1) return;
  const match = matches[0], parts = match?.addressComponents, places = match?.geographies?.["Incorporated Places"];
  if (parts?.state !== venue.state || fold(parts.city || "") !== fold(venue.city) || !parts.streetName ||
      !(" " + fold(street) + " ").includes(" " + fold(parts.streetName) + " ") ||
      match.matchedAddress?.split(" ")[0] !== street.split(" ")[0] || places?.length !== 1) return;
  const place = places[0], line = match.tigerLine, point = match.coordinates;
  if (!place?.BASENAME || !place.GEOID || !line?.tigerLineId || !line.side ||
      !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return;
  return { city: String(place.BASENAME), location: [place.GEOID, line.tigerLineId, line.side, point.x, point.y].join("/") };
}

// Resolve an actual conflict only when every reported locality identifies the same physical address.
export async function verifiedVenueCity(venues: Venue[], read: typeof fetch = fetch) {
  const cities = new Map(venues.map(venue => [fold(venue.city), venue]));
  if (cities.size < 2) return;
  const places = await Promise.all([...cities.values()].map(venue => locate(venue, read)));
  const first = places[0];
  if (!first || !cities.has(fold(first.city)) || !places.every(place => place?.location === first.location)) return;
  return first.city;
}

export async function reconcilePublicVenues(db: Firestore) {
  const ready = await db.collection("eventTips").where("sourceRank", "==", 3).where("status", "==", "pending")
    .where("parseState", "==", "ready").select("listing", "sourceName", "revision", "reason").get();
  const groups = new Map<string, QueryDocumentSnapshot[]>();
  for (const doc of ready.docs) {
    const listing = doc.get("listing") as Listing | null;
    if (!listing || listing.timePrecision !== "time" || !streetOf(listing.address)) continue;
    const key = JSON.stringify([doc.get("sourceName"), matchKey({ ...listing, city: "" })]);
    const group = groups.get(key);
    if (group) group.push(doc);
    else groups.set(key, [doc]);
  }
  let corrected = 0;
  for (const group of groups.values()) {
    let city;
    try { city = await verifiedVenueCity(group.map(doc => doc.get("listing") as Listing)); }
    catch {
      console.warn("The public venue address check will retry at the next sync.");
      continue;
    }
    if (!city) continue;
    const municipality = city;
    corrected += await db.runTransaction(async tx => {
      const current = await tx.getAll(...group.map(doc => doc.ref));
      if (current.some((doc, i) => doc.get("status") !== "pending" || doc.get("parseState") !== "ready" ||
          doc.get("revision") !== group[i].get("revision"))) return 0;
      const changed = current.filter(doc => fold(doc.get("listing.city")) !== fold(municipality));
      for (const doc of changed) {
        const reason = "The source gives " + doc.get("listing.city") + ". The Census address lookup places the venue in " + municipality + ".";
        tx.update(doc.ref, { "listing.city": municipality, reason: [doc.get("reason"), reason].filter(Boolean).join(" "), revision: randomUUID() });
      }
      return changed.length;
    });
  }
  return corrected;
}
