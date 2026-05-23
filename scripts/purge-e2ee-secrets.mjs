// One-time purge of insecure E2EE key material from every user document.
//
// Removes `e2eeKeySecret` and `e2eePrivateKeyBackup`. The old scheme stored the
// backup ciphertext AND the secret that decrypts it in the same readable user
// doc, so anyone with read access could recover the private key and read all
// messages. These fields are deleted so no server-recoverable key material is
// left at rest. The PIN-based flow regenerates a fresh, PIN-encrypted backup.
//
// Usage (dry run, lists affected docs, writes nothing):
//   FIREBASE_ADMIN_PROJECT_ID=... FIREBASE_ADMIN_CLIENT_EMAIL=... \
//   FIREBASE_ADMIN_PRIVATE_KEY="..." node scripts/purge-e2ee-secrets.mjs
//
// Apply (actually deletes the fields):
//   ... node scripts/purge-e2ee-secrets.mjs --apply
//
// Against the emulator instead of prod:
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_ADMIN_PROJECT_ID=ncsm-dev \
//   node scripts/purge-e2ee-secrets.mjs --apply

import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

const APPLY = process.argv.includes("--apply");
const BATCH_SIZE = 400;

function initAdmin() {
  if (getApps().length > 0) return;
  const useEmulator = Boolean(
    process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST
  );
  if (useEmulator) {
    const projectId =
      process.env.FIREBASE_ADMIN_PROJECT_ID ||
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
      "ncsm-dev";
    initializeApp({ projectId });
    return;
  }
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!projectId || !clientEmail || !privateKey) {
    console.error(
      "Missing service-account env vars (FIREBASE_ADMIN_PROJECT_ID, " +
        "FIREBASE_ADMIN_CLIENT_EMAIL, FIREBASE_ADMIN_PRIVATE_KEY), and no emulator host set."
    );
    process.exit(1);
  }
  initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
}

async function main() {
  initAdmin();
  const db = getFirestore();

  const snap = await db.collection("users").get();
  const affected = [];
  for (const doc of snap.docs) {
    const data = doc.data() || {};
    const hasSecret = data.e2eeKeySecret !== undefined;
    const hasBackup = data.e2eePrivateKeyBackup !== undefined;
    if (hasSecret || hasBackup) {
      affected.push({ ref: doc.ref, id: doc.id, hasSecret, hasBackup });
    }
  }

  console.log(`Scanned ${snap.size} user docs.`);
  console.log(`${affected.length} doc(s) carry e2eeKeySecret and/or e2eePrivateKeyBackup:`);
  for (const a of affected) {
    console.log(
      `  ${a.id}  ${a.hasSecret ? "[secret]" : ""}${a.hasBackup ? "[backup]" : ""}`
    );
  }

  if (!APPLY) {
    console.log("\nDry run — nothing written. Re-run with --apply to delete these fields.");
    return;
  }

  let written = 0;
  for (let i = 0; i < affected.length; i += BATCH_SIZE) {
    const chunk = affected.slice(i, i + BATCH_SIZE);
    const batch = db.batch();
    for (const a of chunk) {
      batch.update(a.ref, {
        e2eeKeySecret: FieldValue.delete(),
        e2eePrivateKeyBackup: FieldValue.delete(),
      });
    }
    await batch.commit();
    written += chunk.length;
    console.log(`Purged ${written}/${affected.length}`);
  }
  console.log("\nDone. e2eeKeySecret and e2eePrivateKeyBackup removed from all user docs.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
