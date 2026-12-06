import type { Firestore } from "firebase-admin/firestore";
import { getFlyerImages, processTip, reviewTip, submitTip, TipError } from "./tips";
import { prepareFlyer } from "./flyers";
import { matchKey, type Listing } from "./model";

export async function inboxOperation(db: Firestore, operation: string, uid: string, admin: boolean, payload: Record<string, unknown>) {
  if (operation === "submitEventTip") {
    let images: Buffer[] = [];
    if (payload.flyer != null) {
      if (typeof payload.flyer !== "string" || payload.flyer.length > 740_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload.flyer)) {
        throw new TipError("Choose a smaller image.");
      }
      try { images = [await prepareFlyer(Buffer.from(payload.flyer, "base64"))]; }
      catch { throw new TipError("The flyer could not be read. Choose a JPG, PNG or WebP image."); }
    }
    const tip = await submitTip(db, { url: payload.url, notes: payload.notes, submittedBy: uid, images });
    await processTip(db, tip.id);
    const saved = await db.collection("eventTips").doc(tip.id).get();
    return { received: true, needsFlyer: saved.get("parseState") === "incomplete" && !saved.get("imageCount") && !saved.get("notes") };
  }
  if (!admin) throw new TipError("An event administrator is required.", 403);
  if (operation === "reviewEventTip") return reviewTip(db, uid, payload);
  if (operation === "getEventFlyers") {
    if (typeof payload.id !== "string" || !/^[a-f0-9]{64}$/.test(payload.id)) throw new TipError("Invalid submission.");
    const images = await getFlyerImages(db, payload.id);
    return { images: images.map(b => b.toString("base64")) };
  }
  if (operation !== "listEventTips") throw new TipError("Unknown event operation.");
  const status = payload.waiting === true ? ["queued", "processing", "incomplete", "retry"] : ["ready"];
  let query = db.collection("eventTips").where("status", "==", "pending").where("parseState", "in", status)
    .orderBy("__name__").limit(31);
  if (typeof payload.after === "string" && /^[a-f0-9]{64}$/.test(payload.after)) query = query.startAfter(payload.after);
  const snap = await query.get();
  const rows = snap.docs.slice(0, 30);
  return { next: snap.size > 30 ? rows.at(-1)?.id : null, tips: rows.map(doc => {
    const data = doc.data();
    const listing = data.listing as Listing | null;
    return { id: doc.id, url: data.url, sourceName: data.sourceName, notes: data.notes, reason: data.reason || "",
      revision: data.revision || data.signature || "", parseState: data.parseState, imageCount: data.imageCount || 0,
      occurrence: (listing && !data.eventId && data.parseState === "ready" && matchKey(listing)) || doc.id, priority: listing?.priority || 0,
      listing: listing && { image: listing.image || "", title: listing.title, location: [listing.city, listing.state].join(", "), address: listing.address,
        date: listing.date, endDate: listing.endDate, timePrecision: listing.timePrecision, timeZone: listing.timeZone,
        organizer: listing.organizer, category: listing.category, description: listing.description } };
  }) };
}
