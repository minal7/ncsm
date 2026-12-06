import { type Firestore, type Transaction } from "firebase-admin/firestore";
import { digest, matchKey, validListing, type Listing } from "./model";

type Evidence = Record<string, Listing>;

function choosePrimary(evidence: Evidence) {
  return Object.values(evidence).sort((a, b) =>
    Number(a.status === "withdrawn") - Number(b.status === "withdrawn") ||
    b.priority - a.priority || a.feed.localeCompare(b.feed) || a.externalId.localeCompare(b.externalId)
  )[0];
}

// The publisher links its full-resolution flyer to the exact original Facebook event.
// The local date keeps successive occurrences on a recurring publisher page separate.
function publisherOccurrence(listing: Listing) {
  const page = listing.feed.startsWith("ryvve-") ? listing.source.url : listing.feed === "reviewed" &&
    listing.source.name === "Ryvve" && listing.source.url.startsWith("https://www.facebook.com/events/") ? listing.source.creditUrl : undefined;
  if (!page || !page.startsWith("https://www.ryvve.app/events/")) return;
  const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: listing.timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(listing.date));
  return "publisher-" + digest(page, localDay);
}

// Source bindings survive reschedules. The match index only describes the current public occurrence.
export async function writeListing(db: Firestore, tx: Transaction, listing: Listing, observedAt: Date, related: Listing[] = []) {
  const reports = [listing, ...related];
  if (!reports.every(validListing)) throw new Error("Listing is missing a valid date, US location or source.");
  const matches = db.collection("eventMatches");
  const fingerprint = matchKey(listing);
  const bindings = reports.map(report => db.collection("eventFeeds").doc(report.feed).collection("items").doc(digest(report.feed, report.externalId)));
  const publisherKeys = [...new Set(reports.map(publisherOccurrence).filter((key): key is string => !!key))];
  const [bound, matched, publisherMatches] = await Promise.all([
    tx.getAll(...bindings), fingerprint ? tx.get(matches.doc(fingerprint)) : null, publisherKeys.length ? tx.getAll(...publisherKeys.map(key => matches.doc(key))) : [],
  ]);
  const knownIds = new Set([...bound, ...publisherMatches].map(b => b.get("eventId") as string | undefined).filter(Boolean));
  if (knownIds.size > 1) throw new Error("These reports already belong to different events.");
  const eventId: string = [...knownIds][0] ?? matched?.get("eventId") ?? "evt-" + bindings[0].id;
  if (bound.some(b => (b.get("seenAt")?.toMillis() ?? 0) > observedAt.getTime())) throw new Error("A newer source update is available.");
  const ref = db.collection("events").doc(eventId);
  const snap = await tx.get(ref);
  const evidence: Evidence = { ...snap.get("eventEvidence") };
  reports.forEach((report, i) => { evidence[bindings[i].id] = report; });
  const activePublishers = [...new Set(Object.values(evidence).filter(r => r.status !== "withdrawn").map(publisherOccurrence).filter((key): key is string => !!key))];
  const oldPublishers: string[] = snap.get("eventPublisherKeys") || [];
  const obsolete = oldPublishers.filter(key => !activePublishers.includes(key));
  const retired = obsolete.length ? await tx.getAll(...obsolete.map(key => matches.doc(key))) : [];
  const primary = choosePrimary(evidence);
  const currentMatch = matchKey(primary);
  const oldMatch = snap.get("eventMatch") as string | undefined;
  const previous = oldMatch && oldMatch !== currentMatch ? await tx.get(matches.doc(oldMatch)) : null;
  const current = currentMatch === fingerprint ? matched : currentMatch ? await tx.get(matches.doc(currentMatch)) : null;

  if (previous?.get("eventId") === eventId) tx.delete(previous.ref);
  if (currentMatch && !current?.exists) tx.set(matches.doc(currentMatch), { eventId });
  for (const match of publisherMatches) if (!match.exists && activePublishers.includes(match.id)) tx.set(match.ref, { eventId });
  for (const match of retired) if (match.get("eventId") === eventId) tx.delete(match.ref);

  reports.forEach((report, i) => tx.set(bindings[i], { eventId, seenAt: observedAt, date: new Date(report.date),
    status: report.status, city: report.city, state: report.state }));
  const sources = Object.values(evidence).filter(item => item.status !== "withdrawn" || primary.status === "withdrawn")
    .sort((a, b) => b.priority - a.priority || a.feed.localeCompare(b.feed))
    .flatMap(item => item.imageSource ? [item.source, item.imageSource] : [item.source]).filter((link, i, all) => all.findIndex(other => other.url === link.url) === i);
  const publicFields = {
    title: primary.title, image: primary.image || "", date: new Date(primary.date), endDate: new Date(primary.endDate),
    description: primary.description, organizer: primary.organizer, address: primary.address,
    location: primary.city + ", " + primary.state, city: primary.city, state: primary.state,
    timeZone: primary.timeZone, timePrecision: primary.timePrecision, category: primary.category,
    sources, listingStatus: primary.status, directoryPublished: true,
    eventEvidence: evidence, eventMatch: currentMatch, eventPublisherKeys: activePublishers, updatedAt: observedAt,
    ...(!snap.exists ? { tags: [], attendeesCount: 0 } : {}),
  };
  tx.set(ref, publicFields, { mergeFields: Object.keys(publicFields) });
  return { eventId, outcome: snap.exists ? "updated" : "created" };
}
