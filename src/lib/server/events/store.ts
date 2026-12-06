import { type Firestore, type Transaction } from "firebase-admin/firestore";
import { digest, matchKey, validListing, type Listing } from "./model";

type Evidence = Record<string, Listing>;

function choosePrimary(evidence: Evidence) {
  return Object.values(evidence).sort((a, b) =>
    Number(a.status === "withdrawn") - Number(b.status === "withdrawn") ||
    b.priority - a.priority || a.feed.localeCompare(b.feed) || a.externalId.localeCompare(b.externalId)
  )[0];
}

// Source bindings survive reschedules. The match index only describes the current public occurrence.
export async function writeListing(db: Firestore, tx: Transaction, listing: Listing, observedAt: Date, related: Listing[] = []) {
  const reports = [listing, ...related];
  if (!reports.every(validListing)) throw new Error("Listing is missing a valid date, US location or source.");
  const matches = db.collection("eventMatches");
  const fingerprint = matchKey(listing);
  const bindings = reports.map(report => db.collection("eventFeeds").doc(report.feed).collection("items").doc(digest(report.feed, report.externalId)));
  const [bound, matched] = await Promise.all([
    tx.getAll(...bindings), fingerprint ? tx.get(matches.doc(fingerprint)) : null,
  ]);
  const knownIds = new Set(bound.map(b => b.get("eventId") as string | undefined).filter(Boolean));
  if (knownIds.size > 1) throw new Error("These reports already belong to different events.");
  const eventId: string = [...knownIds][0] ?? matched?.get("eventId") ?? "evt-" + bindings[0].id;
  if (bound.some(b => (b.get("seenAt")?.toMillis() ?? 0) > observedAt.getTime())) throw new Error("A newer source update is available.");
  const ref = db.collection("events").doc(eventId);
  const snap = await tx.get(ref);
  const evidence: Evidence = { ...snap.get("eventEvidence") };
  reports.forEach((report, i) => { evidence[bindings[i].id] = report; });
  const primary = choosePrimary(evidence);
  const currentMatch = matchKey(primary);
  const oldMatch = snap.get("eventMatch") as string | undefined;
  const previous = oldMatch && oldMatch !== currentMatch ? await tx.get(matches.doc(oldMatch)) : null;
  const current = currentMatch === fingerprint ? matched : currentMatch ? await tx.get(matches.doc(currentMatch)) : null;

  if (previous?.get("eventId") === eventId) tx.delete(previous.ref);
  if (currentMatch && !current?.exists) tx.set(matches.doc(currentMatch), { eventId });

  reports.forEach((report, i) => tx.set(bindings[i], { eventId, seenAt: observedAt, date: new Date(report.date),
    status: report.status, city: report.city, state: report.state }));
  const sources = Object.values(evidence).filter(item => item.status !== "withdrawn" || primary.status === "withdrawn")
    .sort((a, b) => b.priority - a.priority || a.feed.localeCompare(b.feed))
    .map(item => item.source).filter((link, i, all) => all.findIndex(other => other.url === link.url) === i);
  const publicFields = {
    title: primary.title, image: primary.image || "", date: new Date(primary.date), endDate: new Date(primary.endDate),
    description: primary.description, organizer: primary.organizer, address: primary.address,
    location: primary.city + ", " + primary.state, city: primary.city, state: primary.state,
    timeZone: primary.timeZone, timePrecision: primary.timePrecision, category: primary.category,
    sources, listingStatus: primary.status, directoryPublished: true,
    eventEvidence: evidence, eventMatch: currentMatch, updatedAt: observedAt,
    ...(!snap.exists ? { tags: [], attendeesCount: 0 } : {}),
  };
  tx.set(ref, publicFields, { mergeFields: Object.keys(publicFields) });
  return { eventId, outcome: snap.exists ? "updated" : "created" };
}
