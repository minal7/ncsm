import type { DocumentReference, DocumentSnapshot, Transaction } from "firebase-admin/firestore";

// Keep old links and member RSVPs addressable after two published listings are combined.
export async function resolveEvent(ref: DocumentReference, tx?: Transaction) {
  const visited = new Set<string>();
  for (;;) {
    if (visited.has(ref.id)) throw new Error("Circular event redirect");
    visited.add(ref.id);
    const snap = tx ? await tx.get(ref) : await ref.get();
    const target = snap.data()?.mergedInto;
    if (!target) return snap;
    if (typeof target !== "string" || !/^evt-[a-f0-9]{64}$/.test(target)) throw new Error("Invalid event redirect");
    ref = ref.parent.doc(target);
  }
}

export function eventIds(event: DocumentSnapshot): string[] {
  return [event.id, ...(event.data()?.mergedEventIds || [])];
}

export function newestRsvp(rows: DocumentSnapshot[]) {
  // The most recent decision also owns the user's selected cars, guests and note.
  return rows.filter(row => row.exists).sort((a, b) =>
    (b.get("rsvpDate")?.toMillis?.() ?? b.updateTime?.toMillis() ?? 0) -
    (a.get("rsvpDate")?.toMillis?.() ?? a.updateTime?.toMillis() ?? 0))[0];
}
