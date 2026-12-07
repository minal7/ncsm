import type { Firestore } from "firebase-admin/firestore";
import { inRegion, type EventRegion } from "../../event-region";
import { digest, listingExpiry, type Listing } from "./model";
import { canCheckPublisherFlyer } from "./flyers";
import { writeListing } from "./store";

export function listingSignature(listing: Listing) {
  return digest(...[listing.feed, listing.externalId, listing.title, listing.date, listing.endDate, listing.timeZone,
    listing.timePrecision, listing.city, listing.state, listing.address, listing.organizer, listing.category,
    listing.description, listing.status, listing.source.name, listing.source.url, listing.source.creditUrl || "", listing.image || "",
    ...(listing.imageSource ? [listing.imageSource.name, listing.imageSource.url] : [])]);
}

export async function stageListing(db: Firestore, listing: Listing, now: Date, holdReason = "") {
  const key = digest(listing.feed, listing.externalId);
  const ref = db.collection("eventTips").doc(key);
  const binding = db.collection("eventFeeds").doc(listing.feed).collection("items").doc(key);
  const signature = holdReason ? digest(listingSignature(listing), holdReason) : listingSignature(listing);
  return db.runTransaction(async tx => {
    const tip = await tx.get(ref);
    if ((tip.get("seenAt")?.toMillis() ?? 0) > now.getTime()) return "unchanged";
    const checkImage = !holdReason && canCheckPublisherFlyer(listing) && listing.status === "scheduled";
    const changed = signature !== tip.get("signature") || (checkImage && tip.get("kind") === "calendar" && !tip.get("checksFlyer"));
    const status = listing.status === "scheduled" ? "pending" : "inactive";
    // Hide superseded details immediately. The replacement schedule needs its own admin approval.
    if (changed && tip.get("eventId") && tip.get("status") === "published") {
      const approved = tip.get("listing") as Listing;
      await writeListing(db, tx, { ...approved, status: listing.status === "scheduled" ? "withdrawn" : listing.status }, now);
    }
    tx.set(binding, { seenAt: now, date: new Date(listing.date), city: listing.city, state: listing.state, status: listing.status }, { merge: true });
    const fields = { seenAt: now, ...((changed || (!tip.get("reviewUntil") && tip.get("status") === "pending")) ?
      { reviewUntil: status === "pending" ? listingExpiry(listing) : null } : {}), ...(changed ? { kind: "calendar", status, signature, listing,
      url: listing.source.url, sourceName: listing.source.name, notes: "", revision: signature, reason: holdReason,
      checksFlyer: Boolean(checkImage), parseToken: null, parseDue: checkImage ? now : null, parseState: holdReason ? "incomplete" : checkImage ? "queued" : "ready",
      ...(!tip.exists ? { createdAt: now } : {}) } : {}) };
    tx.set(ref, fields, { mergeFields: Object.keys(fields) });
    return !changed ? "unchanged" : status === "pending" ? "queued" : "inactive";
  });
}

export async function withdrawMissing(db: Firestore, feed: string, seen: Set<string>, from: Date, to: Date, now: Date, region: EventRegion) {
  const bindings = await db.collection("eventFeeds").doc(feed).collection("items")
    .where("date", ">=", from).where("date", "<=", to).get();
  let count = 0;
  for (const item of bindings.docs) {
    if (!inRegion(region, item.get("city"), item.get("state")) || seen.has(item.id) || item.get("status") === "withdrawn" || item.get("seenAt").toMillis() >= now.getTime()) continue;
    const tip = await db.collection("eventTips").doc(item.id).get();
    const listing = tip.get("listing") as Listing | undefined;
    if (listing && await stageListing(db, { ...listing, status: "withdrawn" }, now) === "inactive") count++;
  }
  return count;
}
