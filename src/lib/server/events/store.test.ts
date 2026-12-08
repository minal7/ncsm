import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { expect, it } from "vitest";
import { digest, type Listing } from "./model";
import { stageListing, listingSignature, withdrawMissing } from "./stage";
import { writeListing } from "./store";
import { expireTips, reviewTip } from "./tips";

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("matches the verified Facebook flyer to the same publisher occurrence across title variations", async () => {
  const app = initializeApp({ projectId: "demo-ncsm-events-test" }, randomUUID());
  try {
    const db = getFirestore(app), key = randomUUID();
    const page = "https://www.ryvve.app/events/santacruz/" + key;
    const syndicated: Listing = { feed: "ryvve-ca", externalId: key, priority: 10, source: { name: "Ryvve", url: page }, title: "Santa Cruz Coffee Meet",
      date: "2098-07-05T16:00:00.000Z", endDate: "2098-07-05T18:00:00.000Z", timePrecision: "time", timeZone: "America/Los_Angeles",
      city: "Santa Cruz", state: "CA", address: "", organizer: "", category: "cars-and-coffee", description: "", status: "scheduled" };
    const flyer: Listing = { ...syndicated, feed: "reviewed", externalId: "fb-" + key, priority: 30, source: { name: "Ryvve", url: "https://www.facebook.com/events/12345", creditUrl: page }, title: "Sunday Cars & Coffee" };
    const save = (item: Listing) => db.runTransaction(tx => writeListing(db, tx, item, new Date()));
    const first = await save(syndicated);
    expect((await save(flyer)).eventId).toBe(first.eventId);
    expect((await save({ ...syndicated, externalId: key + "/next", date: "2098-07-12T16:00:00.000Z", endDate: "2098-07-12T18:00:00.000Z" })).eventId).not.toBe(first.eventId);
  } finally { await deleteApp(app); }
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("keeps approval, stable occurrence IDs and RSVPs consistent across retries and source changes", async () => {
  const app = initializeApp({ projectId: "demo-stable-" + randomUUID().slice(0, 8) }, randomUUID());
  try {
    const db = getFirestore(app);
    const key = randomUUID();
    const listing: Listing = { feed: "club-" + key, externalId: "42", priority: 20, source: { name: "Test club", url: "https://club.example/events/42" },
      title: "Monthly Meet " + key, date: "2098-06-09T16:00:00.000Z", endDate: "2098-06-09T18:00:00.000Z",
      timePrecision: "time", timeZone: "America/Los_Angeles", city: "Oakland", state: "CA", address: "10 Park Avenue",
      category: "meetup", organizer: "Club", description: "", status: "scheduled" };
    const now = new Date();
    const id = digest(listing.feed, listing.externalId);
    const publicRef = db.collection("events").doc("evt-" + id);
    await Promise.all([stageListing(db, listing, now), stageListing(db, listing, now)]);
    expect((await publicRef.get()).exists).toBe(false);
    const approve = (draft: Listing) => reviewTip(db, "admin", { id: digest(draft.feed, draft.externalId), revision: listingSignature(draft), action: "publish" });
    const decisions = await Promise.allSettled([approve(listing), approve(listing)]);
    expect(decisions.filter(r => r.status === "fulfilled")).toHaveLength(1);
    await publicRef.update({ attendeesCount: 3 });
    const revision = { ...listing, title: "Unreviewed replacement", address: "20 Private Road" };
    await stageListing(db, revision, new Date());
    const held = await publicRef.get();
    expect(held.get("listingStatus")).toBe("withdrawn");
    expect(held.get("title")).toBe(listing.title);
    expect(held.get("address")).toBe(listing.address);
    expect(Object.values(held.get("eventEvidence"))).not.toContainEqual(revision);
    await stageListing(db, listing, new Date());
    expect((await approve(listing)).eventId).toBe(publicRef.id);
    const second = { ...listing, feed: "syndicated-" + key, priority: 10, address: "10 Park Ave, Oakland, CA 94612, USA", source: { name: "Calendar", url: "https://events.example/42" } };
    await stageListing(db, second, new Date()); expect((await approve(second)).eventId).toBe(publicRef.id);
    expect((await publicRef.get()).get("sources")).toHaveLength(2);
    await stageListing(db, listing, new Date());
    const tip = db.collection("eventTips").doc(id);
    expect((await tip.get()).get("status")).toBe("published");
    const moved = { ...listing, date: "2098-06-10T16:00:00.000Z", endDate: "2098-06-10T18:00:00.000Z" };
    await stageListing(db, moved, new Date());
    expect((await tip.get()).get("status")).toBe("pending");
    await expect(approve(listing)).rejects.toThrow("changed");
    expect((await approve(moved)).eventId).toBe(publicRef.id);
    expect((await publicRef.get()).get("attendeesCount")).toBe(3);
    await withdrawMissing(db, listing.feed, new Set(), new Date("2098-06-10"), new Date("2098-06-11"), new Date(Date.now() + 1000), "bay-area");
    expect((await tip.get()).get("status")).toBe("inactive");
    const another = { ...listing, externalId: "43", title: "Grouped meet " + key };
    const report = { ...second, externalId: "43", title: another.title };
    const pending = [another, report].map(x => ({ id: digest(x.feed, x.externalId), revision: listingSignature(x) }));
    await Promise.all([stageListing(db, another, new Date()), stageListing(db, report, new Date())]);
    await expect(reviewTip(db, "admin", { ...pending[0], action: "publish", related: [{ ...pending[1], revision: "stale" }] })).rejects.toThrow("changed");
    const combined = await reviewTip(db, "admin", { ...pending[0], action: "publish", related: [pending[1]] });
    const published = await db.collection("events").doc(combined.eventId!).get();
    expect(published.get("sources")).toHaveLength(2);
    for (const row of pending) expect((await db.collection("eventTips").doc(row.id).get()).get("eventId")).toBe(combined.eventId);
    const past = { ...listing, externalId: "past", date: "2000-01-01T16:00:00.000Z", endDate: "2000-01-01T16:00:00.000Z" };
    await stageListing(db, past, new Date());
    await expireTips(db, new Date());
    expect((await db.collection("eventTips").doc(digest(past.feed, past.externalId)).get()).get("status")).toBe("expired");
  } finally { await deleteApp(app); }
}, 30_000);
