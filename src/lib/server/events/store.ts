import type { DocumentSnapshot, Firestore, Transaction } from "firebase-admin/firestore";
import { digest, matchKey, validListing, type Listing } from "./model";
import { eventIds, resolveEvent } from "./aliases";

type Evidence = Record<string, Listing>;

function ranked(evidence: Evidence) {
  return Object.values(evidence).sort((a, b) =>
    Number(a.status === "withdrawn") - Number(b.status === "withdrawn") ||
    b.priority - a.priority || a.feed.localeCompare(b.feed) || a.externalId.localeCompare(b.externalId));
}

export function publishedMatch(evidence: Evidence) {
  const primary = ranked(evidence)[0];
  return primary && primary.status !== "withdrawn" ? matchKey(primary) : null;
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

function binding(db: Firestore, report: Listing) {
  return db.collection("eventFeeds").doc(report.feed).collection("items").doc(digest(report.feed, report.externalId));
}

function firstPublished(a: DocumentSnapshot, b: DocumentSnapshot) {
  if (!a.exists) return b;
  const left = a.createTime!, right = b.createTime!;
  return left.seconds < right.seconds || (left.seconds === right.seconds &&
    (left.nanoseconds < right.nanoseconds || (left.nanoseconds === right.nanoseconds && a.id < b.id))) ? a : b;
}

// The same transaction claims the place/time index, attaches all evidence and hides a
// redundant card. RSVPs keep their original records and share a single canonical roster.
async function saveOccurrence(db: Firestore, tx: Transaction, original: DocumentSnapshot, reports: Listing[], now: Date,
  linked: DocumentSnapshot[] = []) {
  const matches = db.collection("eventMatches");
  const evidence: Evidence = { ...original.get("eventEvidence") };
  for (const r of reports) evidence[digest(r.feed, r.externalId)] = r;
  const key = publishedMatch(evidence);
  const indexed = key ? await tx.get(matches.doc(key)) : undefined;
  if (!reports.length && original.get("eventMatch") === key && (!key || indexed?.get("eventId") === original.id)) {
    return { eventId: original.id, outcome: "unchanged" };
  }

  const parents = new Map<string, DocumentSnapshot>();
  if (original.exists) parents.set(original.id, original);
  for (const other of linked) {
    if (other.id === original.id) continue;
    if (!key || !other.get("directoryPublished") || publishedMatch(other.get("eventEvidence") || {}) !== key) {
      throw new Error("The bound sources describe different occurrences.");
    }
    parents.set(other.id, other);
  }
  const indexedId = indexed?.get("eventId");
  if (indexedId && indexedId !== original.id) {
    const other = await resolveEvent(db.collection("events").doc(indexedId), tx);
    if (other.id !== original.id && other.get("directoryPublished") && publishedMatch(other.get("eventEvidence") || {}) === key) {
      parents.set(other.id, other);
    }
  }

  const winner = [...parents.values()].reduce(firstPublished, original);
  const losers = [...parents.values()].filter(p => p.id !== winner.id);
  // Newly approved revisions override any previous copy of the same source.
  for (const parent of parents.values()) {
    for (const [id, report] of Object.entries(parent.get("eventEvidence") || {})) evidence[id] ??= report as Listing;
  }
  const byPriority = ranked(evidence), primary = byPriority[0];
  const active = byPriority.filter(r => r.status !== "withdrawn");
  const sources = (active.length ? active : byPriority).flatMap(r => r.imageSource ? [r.source, r.imageSource] : [r.source])
    .filter((link, i, all) => all.findIndex(other => other.url === link.url) === i);
  const publisherKeys = [...new Set(active.map(publisherOccurrence).filter((s): s is string => !!s))];
  const currentKeys = new Set([key, ...publisherKeys].filter((s): s is string => !!s));
  const owners = [winner, ...losers];
  const ids = [...new Set(owners.flatMap(eventIds))];
  const previousKeys = owners.flatMap(s => [s.get("eventMatch"), ...(s.get("eventPublisherKeys") || [])]);
  const keys = [...new Set([...previousKeys.filter(Boolean), ...currentKeys])];
  const indices = keys.length ? await tx.getAll(...keys.map(k => matches.doc(k))) : [];
  let attendeesCount = winner.exists ? winner.get("attendeesCount") || 0 : 0;
  if (losers.length) {
    const rosters = await Promise.all(ids.map(id => tx.get(db.collection("events").doc(id).collection("rsvps").select())));
    attendeesCount = new Set(rosters.flatMap(s => s.docs.map(d => d.id))).size;
  }

  for (const doc of indices) {
    const owner = doc.get("eventId");
    if (currentKeys.has(doc.id)) {
      if (!owner || ids.includes(owner) || doc.id === key) tx.set(doc.ref, { eventId: winner.id });
    } else if (ids.includes(owner)) tx.delete(doc.ref);
  }
  for (const r of reports) tx.set(binding(db, r), { eventId: winner.id, seenAt: now, date: new Date(r.date),
    status: r.status, city: r.city, state: r.state });
  for (const loser of losers) tx.update(loser.ref, { mergedInto: winner.id, directoryPublished: false, listingStatus: "withdrawn" });

  const sameStart = active.filter(r => Date.parse(r.date) === Date.parse(primary.date));
  let end = Date.parse(primary.endDate);
  if (primary.timePrecision === "time" && end === Date.parse(primary.date)) {
    const reportedEnds = new Set(sameStart.filter(r => r.timePrecision === "time").map(r => Date.parse(r.endDate)).filter(t => t > end));
    if (reportedEnds.size === 1) end = [...reportedEnds][0];
  }
  const publicFields = {
    title: primary.title, image: primary.image || sameStart.find(r => r.image)?.image || "", date: new Date(primary.date), endDate: new Date(end),
    description: primary.description || sameStart.find(r => r.description)?.description || "", organizer: primary.organizer || sameStart.find(r => r.organizer)?.organizer || "",
    address: primary.address, location: primary.city + ", " + primary.state, city: primary.city, state: primary.state,
    timeZone: primary.timeZone, timePrecision: primary.timePrecision, category: primary.category,
    sources, listingStatus: primary.status, directoryPublished: true, eventEvidence: evidence,
    eventMatch: key, eventPublisherKeys: publisherKeys, updatedAt: now,
    ...(!winner.exists && { tags: [], attendeesCount: 0 }),
    ...(losers.length > 0 && { mergedEventIds: ids.filter(id => id !== winner.id), attendeesCount,
      tags: [...new Set(owners.flatMap(doc => doc.get("tags") || []))] }),
  };
  tx.set(winner.ref, publicFields, { mergeFields: Object.keys(publicFields) });
  return { eventId: winner.id, outcome: losers.length ? "merged" : winner.exists ? "updated" : "created" };
}

export async function writeListing(db: Firestore, tx: Transaction, listing: Listing, observedAt: Date, related: Listing[] = []) {
  const reports = [listing, ...related];
  if (!reports.every(validListing)) throw new Error("Listing is missing a valid date, US location or source.");
  const bindings = reports.map(r => binding(db, r));
  const publisherKeys = [...new Set(reports.map(publisherOccurrence).filter((s): s is string => !!s))];
  const [bound, published] = await Promise.all([tx.getAll(...bindings),
    publisherKeys.length ? tx.getAll(...publisherKeys.map(k => db.collection("eventMatches").doc(k))) : []]);
  if (bound.some(b => (b.get("seenAt")?.toMillis() ?? 0) > observedAt.getTime())) throw new Error("A newer source update is available.");
  const known = [...new Set([...bound, ...published].map(d => d.get("eventId") as string | undefined).filter((s): s is string => !!s))];
  if (!known.length) known.push("evt-" + bindings[0].id);
  const events = await Promise.all(known.map(id => resolveEvent(db.collection("events").doc(id), tx)));
  return saveOccurrence(db, tx, events[0], reports, observedAt, events.slice(1));
}

export function reindexEvent(db: Firestore, id: string) {
  return db.runTransaction(async tx => {
    const snap = await tx.get(db.collection("events").doc(id));
    if (!snap.get("directoryPublished") || !Object.keys(snap.get("eventEvidence") || {}).length) return { eventId: id, outcome: "unchanged" };
    return saveOccurrence(db, tx, snap, [], new Date());
  });
}
