import { randomUUID } from "node:crypto";
import { Firestore } from "firebase-admin/firestore";
import sharp from "sharp";
import { expect, it } from "vitest";
import { directoryImage, publicEventImage } from "./public-image";

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("shows the public flyer's selected frame, protects member evidence, and covers a calendar with no photo", async () => {
  const db = new Firestore({ projectId: "demo-photo-" + randomUUID().slice(0, 8) });
  const id = "evt-" + "a".repeat(64), event = db.collection("events").doc(id), tip = db.collection("eventTips").doc("tip");
  const bytes = await sharp({ create: { width: 280, height: 200, channels: 3, background: "red" } }).jpeg().toBuffer();
  try {
    await event.set({ title: "Cars & Coffee <Sunday>", date: new Date(), directoryPublished: true, listingStatus: "scheduled", location: "Antioch, CA" });
    const batch = db.batch();
    batch.set(tip, { eventId: id, imageCount: 2, coverIndex: 1, status: "published", parseState: "ready", submittedBy: "feed:local" });
    batch.set(tip.collection("evidence").doc("1"), { bytes });
    await batch.commit();
    expect(directoryImage(id, true, "")).toBe("/api/events/" + id + "/image");
    expect(await publicEventImage(db, id)).toEqual({ kind: "source-flyer", bytes });
    await tip.update({ mediaOrigin: "member" });
    const cover = await publicEventImage(db, id);
    expect(cover?.kind).toBe("listing-cover");
    expect((await sharp(cover!.bytes).metadata()).width).toBe(960);
    await event.update({ listingStatus: "withdrawn" });
    expect(await publicEventImage(db, id)).toBeUndefined();
  } finally { await db.terminate(); }
});
