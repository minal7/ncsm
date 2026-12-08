import { randomUUID } from "node:crypto";
import { Firestore, Timestamp } from "firebase-admin/firestore";
import { expect, it } from "vitest";
import { readEventPage, runDbOperation } from "../db-service";
import { digest, matchKey, type Listing } from "./model";
import { publicEventImage } from "./public-image";
import { reindexEvent, writeListing } from "./store";

const listing: Listing = { feed: "club", externalId: "december", title: "Vintage Cars & Coffee", city: "Los Gatos", state: "CA",
  address: "130 North Santa Cruz Avenue, Los Gatos, CA", date: "2098-12-20T16:00:00.000Z", endDate: "2098-12-20T19:00:00.000Z",
  timePrecision: "time", timeZone: "America/Los_Angeles", priority: 20, organizer: "Club", category: "meetup",
  description: "", source: { name: "Club calendar", url: "https://example.org/club" }, status: "scheduled" };
const flyer: Listing = { ...listing, feed: "reviewed", externalId: "flyer", title: "Sunday Gathering", priority: 30,
  date: "2098-12-20T08:00:00-08:00", endDate: "2098-12-20T08:00:00-08:00", address: "Loma Brewing, 130 N. Santa Cruz Ave., Los Gatos, CA 95030, USA",
  source: { name: "Organizer flyer", url: "https://example.org/flyer" } };

it("matches a precise time and venue despite different titles, local offsets and address formats", () => {
  expect(matchKey(listing)).toBe(matchKey(flyer));
  const millValley = { ...listing, city: "Mill Valley", address: "800 Redwood Hwy" };
  expect(matchKey(millValley)).toBe(matchKey({ ...millValley, title: "Motor Social at Strawberry Village", address: "800 Redwood Highway Frontage Road, Mill Valley, CA" }));
  expect(matchKey({ ...millValley, city: "Other City" })).not.toBe(matchKey({ ...millValley, city: "Other City", address: "800 Redwood Hwy Frontage Rd" }));
  expect(matchKey(listing)).not.toBe(matchKey({ ...listing, address: "130 S Santa Cruz Ave" }));
  expect(matchKey(listing)).not.toBe(matchKey({ ...listing, date: "2098-12-20T17:00:00Z" }));
  expect(matchKey(listing)).not.toBe(matchKey({ ...listing, city: "San Jose" }));
  expect(matchKey({ ...listing, address: "130 N Santa Cruz Ave, Suite 2" })).not.toBe(matchKey({ ...listing, address: "130 N Santa Cruz Ave, Suite 3" }));
  expect(matchKey({ ...listing, address: "130 N Santa Cruz Ave, Suite 2" })).toBe(matchKey({ ...listing, address: "130 North Santa Cruz Avenue Ste. 2" }));
  expect(matchKey({ ...listing, timePrecision: "day" })).not.toBe(matchKey({ ...flyer, timePrecision: "day" }));
  expect(matchKey({ ...listing, address: "DM for address" })).toBeNull();
  expect(matchKey({ ...listing, address: "Los Gatos, CA" })).toBeNull();
  expect(matchKey({ ...listing, address: "Los Gatos CA 95030" })).toBeNull();
  expect(matchKey({ ...listing, address: "Main Street & Oak Avenue" })).toBe(matchKey({ ...flyer, address: "Oak Ave and Main St." }));
  expect(matchKey({ ...listing, address: "Main Street & Oak Avenue" })).not.toBe(matchKey({ ...flyer, address: "Main St & Elm Ave" }));
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("combines old listings, links, source images and membership, then accepts future updates on either ID", async () => {
  const db = new Firestore({ projectId: "demo-merge-" + randomUUID().slice(0, 8) });
  const rows = [listing, flyer];
  const refs = rows.map(r => db.collection("events").doc("evt-" + digest(r.feed, r.externalId)));
  const [first, duplicate] = refs;
  const op = (operation: string, payload: Record<string, unknown>) => runDbOperation({ db, operation, payload, authUid: "member" });
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  try {
    for (const [i, row] of rows.entries()) {
      const id = digest(row.feed, row.externalId), ref = refs[i];
      await ref.set({ title: row.title, date: new Date(row.date), directoryPublished: true, listingStatus: "scheduled",
        eventEvidence: { [id]: row }, eventMatch: id, tags: [], attendeesCount: i + 1 });
      await db.collection("eventMatches").doc(id).set({ eventId: ref.id });
      await db.collection("eventFeeds").doc(row.feed).collection("items").doc(id).set({ eventId: ref.id });
      await ref.collection("rsvps").doc("member").set({ userId: "member", status: "going", rsvpDate: Timestamp.fromMillis(1000 + i),
        note: i ? "Bringing my car" : "Earlier note", carsToDisplay: i ? ["my-car"] : [] });
    }
    await duplicate.collection("rsvps").doc("another").set({ userId: "another", status: "interested", rsvpDate: Timestamp.now() });
    const tip = db.collection("eventTips").doc("flyer");
    await tip.set({ eventId: duplicate.id, status: "published", parseState: "ready", mediaOrigin: "public-feed", imageCount: 1 });
    await tip.collection("evidence").doc("0").set({ bytes: jpeg });
    // Index the newer link first. The oldest public URL still wins.
    await reindexEvent(db, duplicate.id);
    expect(await reindexEvent(db, first.id)).toMatchObject({ eventId: first.id, outcome: "merged" });
    expect(await reindexEvent(db, first.id)).toMatchObject({ outcome: "unchanged" });
    expect((await duplicate.get()).get("mergedInto")).toBe(first.id);
    expect((await first.get()).get("sources")).toHaveLength(2);
    expect((await first.get()).get("endDate").toDate().toISOString()).toBe(listing.endDate);
    expect((await first.get()).get("attendeesCount")).toBe(2);
    expect((await readEventPage(db, {}, false)).events.map(e => e.id)).toEqual([first.id]);
    expect((await readEventPage(db, { eventId: duplicate.id }, true)).events[0].id).toBe(first.id);
    expect(await publicEventImage(db, first.id)).toEqual({ bytes: jpeg, kind: "source-flyer" });
    expect(await publicEventImage(db, duplicate.id)).toEqual({ bytes: jpeg, kind: "source-flyer" });
    expect(await op("checkRsvp", { eventId: first.id, userId: "member" })).toMatchObject({ attending: true, data: { note: "Bringing my car", carsToDisplay: ["my-car"] } });
    expect(await op("listEventAttendees", { eventId: duplicate.id })).toMatchObject({ attendees: [{ userId: "another" }, { userId: "member", note: "Bringing my car" }] });
    const third = { ...listing, title: "Community show", feed: "third", source: { name: "Third", url: "https://example.org/third" } };
    const save = (row: Listing) => db.runTransaction(tx => writeListing(db, tx, row, new Date()));
    expect((await save(third)).eventId).toBe(first.id);
    expect((await save(flyer)).eventId).toBe(first.id);
    expect((await first.get()).get("sources")).toHaveLength(3);
    await save({ ...third, endDate: "2098-12-20T20:00:00.000Z" });
    expect((await first.get()).get("endDate").toDate().toISOString()).toBe(listing.date);
    const data = { status: "interested", guestCount: 2, carsToDisplay: ["my-other-car"] };
    await op("rsvpEvent", { eventId: duplicate.id, userId: "member", data });
    expect((await first.get()).get("attendeesCount")).toBe(2);
    expect(await op("checkRsvp", { eventId: duplicate.id, userId: "member" })).toMatchObject({ data });
    await op("rsvpEvent", { eventId: first.id, userId: "member", data: { ...data, status: "not-going" } });
    expect((await first.get()).get("attendeesCount")).toBe(1);
    expect(await op("checkRsvp", { eventId: duplicate.id, userId: "member" })).toEqual({ attending: false });
  } finally { await db.terminate(); }
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("claims one occurrence during simultaneous first publication from differently named sources", async () => {
  const db = new Firestore({ projectId: "demo-slot-" + randomUUID().slice(0, 8) });
  try {
    const result = await Promise.all([listing, flyer].map(row => db.runTransaction(tx => writeListing(db, tx, row, new Date()))));
    expect(new Set(result.map(r => r.eventId)).size).toBe(1);
    const live = await db.collection("events").where("directoryPublished", "==", true).get();
    expect(live.size).toBe(1);
    expect(live.docs[0].get("sources")).toHaveLength(2);
  } finally { await db.terminate(); }
});
