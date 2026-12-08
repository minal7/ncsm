import { parseArgs } from "node:util";
import { Firestore, type DocumentReference, type DocumentSnapshot } from "firebase-admin/firestore";
import { resolveEvent } from "../../src/lib/server/events/aliases";
import { digest, type Listing } from "../../src/lib/server/events/model";
import { publishedMatch, reindexEvent } from "../../src/lib/server/events/store";

// Older tip and feed references are also valid through the redirect. Repoint them in
// bounded transactions so cleanup can be interrupted or repeated during active imports.
async function updateReferences(db: Firestore, alias: DocumentSnapshot) {
  const evidence = Object.values(alias.get("eventEvidence") || {}) as Listing[];
  const tips = await db.collection("eventTips").where("eventId", "==", alias.id).select().get();
  const refs: DocumentReference[] = [...tips.docs.map(d => d.ref), ...evidence.map(r =>
    db.collection("eventFeeds").doc(r.feed).collection("items").doc(digest(r.feed, r.externalId)))];
  for (let i = 0; i < refs.length; i += 100) {
    await db.runTransaction(async tx => {
      const target = await resolveEvent(alias.ref, tx);
      if (target.id === alias.id || !target.exists) return;
      const rows = await tx.getAll(...refs.slice(i, i + 100));
      for (const row of rows) if (row.get("eventId") === alias.id) tx.update(row.ref, { eventId: target.id });
    });
  }
}

async function main() {
  const { values } = parseArgs({ options: { write: { type: "boolean", default: false } } });
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT;
  if (!projectId) throw new Error("Set GOOGLE_CLOUD_PROJECT to the directory project.");
  const db = new Firestore({ projectId });
  try {
    const events = db.collection("events");
    const groups = new Map<string, { id: string; title: string }[]>();
    let scanned = 0, merged = 0, indexed = 0;
    let cursor: DocumentSnapshot | undefined;
    do {
      let query = events.where("directoryPublished", "==", true).orderBy("__name__")
        .select("eventEvidence", "eventMatch", "title").limit(100);
      if (cursor) query = query.startAfter(cursor);
      const page = await query.get();
      for (const doc of page.docs) {
        const evidence = doc.get("eventEvidence");
        if (!evidence || !Object.keys(evidence).length) continue;
        scanned++;
        const key = publishedMatch(evidence);
        if (key) {
          const group = groups.get(key) || [];
          group.push({ id: doc.id, title: doc.get("title") });
          groups.set(key, group);
        }
        if (values.write) {
          const change = await reindexEvent(db, doc.id);
          if (change.outcome === "merged") { merged++; console.log("Canonical event " + change.eventId); }
          if (change.outcome === "updated") indexed++;
        }
      }
      cursor = page.size === 100 ? page.docs.at(-1) : undefined;
    } while (cursor);
    for (const group of groups.values()) if (group.length > 1) console.log("Matching listings", group);
    if (values.write) {
      const aliases = await events.where("mergedInto", ">", "").get();
      for (const doc of aliases.docs) await updateReferences(db, doc);
    }
    console.log(JSON.stringify({ projectId, write: values.write, scanned, merged, indexed,
      duplicateGroups: [...groups.values()].filter(group => group.length > 1).length }));
  } finally { await db.terminate(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
