import type { Firestore } from "firebase-admin/firestore";
import { inRegion, type EventRegion } from "../../src/lib/event-region";
import { listingExpiry, matchKey, validListing, type Listing } from "../../src/lib/server/events/model";
import { reviewTip, TipError } from "../../src/lib/server/events/tips";

type Draft = {
  id: string; revision: string; kind?: string; submittedBy?: string; sourceRank?: number;
  status: string; parseState: string; eventId?: string; listing?: Listing;
};

export function publicationGroups(drafts: Draft[], region: EventRegion, now: Date) {
  const groups = new Map<string, Draft[]>();
  for (const draft of drafts) {
    const listing = draft.listing;
    const imported = draft.kind === "calendar" || draft.submittedBy?.startsWith("feed:") || Number(draft.sourceRank) > 0;
    if (!imported || draft.status !== "pending" || draft.parseState !== "ready" || !draft.revision ||
        !listing || !listing.source.url || listing.status !== "scheduled" || !validListing(listing) ||
        !inRegion(region, listing.city, listing.state) || listingExpiry(listing) <= now) continue;
    const key = (!draft.eventId && matchKey(listing)) || draft.id;
    const group = groups.get(key);
    if (group) group.push(draft);
    else groups.set(key, [draft]);
  }
  return [...groups.values()].map(group => group.sort((a, b) => b.listing!.priority - a.listing!.priority || a.id.localeCompare(b.id)));
}

export async function publishReadyEvents(db: Firestore, region: EventRegion, feed?: string) {
  const ready = await db.collection("eventTips").where("status", "==", "pending").where("parseState", "==", "ready")
    .select("revision", "signature", "kind", "submittedBy", "sourceRank", "status", "parseState", "eventId", "listing").get();
  const drafts = ready.docs.filter(doc => !feed || doc.get("listing.feed") === feed)
    .map(doc => ({ ...doc.data(), id: doc.id, revision: doc.get("revision") || doc.get("signature") }) as Draft);
  const published = new Set<string>();
  let reports = 0, changedDuringReview = 0, failures = 0;
  for (const group of publicationGroups(drafts, region, new Date())) {
    for (let i = 0; i < group.length; i += 30) {
      const [first, ...related] = group.slice(i, i + 30).map(({ id, revision }) => ({ id, revision }));
      try {
        const { eventId } = await reviewTip(db, "service:daily-event-publisher", { ...first, action: "publish", related });
        if (eventId) published.add(eventId);
        reports += related.length + 1;
      } catch (error) {
        if (error instanceof TipError && error.status === 409) changedDuringReview++;
        else { failures++; console.error("Could not publish event submission " + first.id + ": " + (error instanceof Error ? error.message : "write failed")); }
      }
    }
  }
  return { events: published.size, reports, changedDuringReview, failures };
}
