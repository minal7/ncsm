import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { MessagePinBackup, MessagePinStatus, MessagePinUnlockResult } from "@/types";

const PIN_COLLECTION = "messagePinEscrows";
const PIN_VERSION = 1;
const PIN_ATTEMPT_LIMIT = 10;
const PIN_SALT_BYTES = 16;
const SERVER_SHARE_BYTES = 32;
const PUBLIC_KEY_BYTES = 65;
const PRF_SALT_BYTES = 32;
const IV_BYTES = 12;
const CIPHERTEXT_MIN_BYTES = 16;
const CIPHERTEXT_MAX_BYTES = 100_000;
const CREDENTIAL_ID_MIN_BYTES = 16;
const CREDENTIAL_ID_MAX_BYTES = 1024;

type MessagePinRecord = {
  version: 1;
  status: "active";
  attempts: number;
  pinSalt: string;
  pinVerifier: string;
  publicKey: string;
  backup: MessagePinBackup;
  serverShare: string;
};

export class MessagePinError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string
  ) {
    super(message);
    this.name = "MessagePinError";
  }
}

function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new MessagePinError(400, `${label} must be an object`, "invalid_payload");
  }
  return value as Record<string, unknown>;
}

function requireUid(uid: string): string {
  if (typeof uid !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(uid)) {
    throw new MessagePinError(400, "Invalid account", "invalid_payload");
  }
  return uid;
}

function requirePin(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9]{4}$/.test(value)) {
    throw new MessagePinError(400, "PIN must be exactly four ASCII digits", "invalid_payload");
  }
  return value;
}

function decodeBase64(
  value: unknown,
  label: string,
  options: { url?: boolean; exactBytes?: number; minBytes?: number; maxBytes?: number } = {}
): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 200_000) {
    throw new MessagePinError(400, `${label} is invalid`, "invalid_payload");
  }
  const isUrl = options.url === true;
  const pattern = isUrl
    ? /^[A-Za-z0-9_-]+$/
    : /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
  if (!pattern.test(value)) {
    throw new MessagePinError(400, `${label} is invalid`, "invalid_payload");
  }

  const bytes = Buffer.from(value, isUrl ? "base64url" : "base64");
  if (options.exactBytes != null && bytes.length !== options.exactBytes) {
    throw new MessagePinError(400, `${label} is invalid`, "invalid_payload");
  }
  if (options.minBytes != null && bytes.length < options.minBytes) {
    throw new MessagePinError(400, `${label} is invalid`, "invalid_payload");
  }
  if (options.maxBytes != null && bytes.length > options.maxBytes) {
    throw new MessagePinError(400, `${label} is invalid`, "invalid_payload");
  }

  // Reject non-canonical encodings that Buffer.from would otherwise accept.
  const canonical = bytes.toString(isUrl ? "base64url" : "base64");
  if (canonical !== value) {
    throw new MessagePinError(400, `${label} is invalid`, "invalid_payload");
  }
  return value;
}

function validateBackup(value: unknown): MessagePinBackup {
  const backup = requireRecord(value, "backup");
  if (backup.version !== PIN_VERSION) {
    throw new MessagePinError(400, "backup is invalid", "invalid_payload");
  }
  return {
    version: 1,
    credentialId: decodeBase64(backup.credentialId, "backup.credentialId", {
      url: true,
      minBytes: CREDENTIAL_ID_MIN_BYTES,
      maxBytes: CREDENTIAL_ID_MAX_BYTES,
    }),
    prfSalt: decodeBase64(backup.prfSalt, "backup.prfSalt", {
      url: true,
      exactBytes: PRF_SALT_BYTES,
    }),
    iv: decodeBase64(backup.iv, "backup.iv", { exactBytes: IV_BYTES }),
    ciphertext: decodeBase64(backup.ciphertext, "backup.ciphertext", {
      minBytes: CIPHERTEXT_MIN_BYTES,
      maxBytes: CIPHERTEXT_MAX_BYTES,
    }),
  };
}

function messagePinPepper(): Buffer {
  const encoded = process.env.MESSAGE_PIN_PEPPER || "";
  if (!encoded) {
    throw new MessagePinError(500, "Message PIN is unavailable", "pin_unavailable");
  }
  let pepper: Buffer;
  try {
    pepper = Buffer.from(encoded, "base64");
  } catch {
    throw new MessagePinError(500, "Message PIN is unavailable", "pin_unavailable");
  }
  if (pepper.length < 32 || pepper.toString("base64") !== encoded) {
    throw new MessagePinError(500, "Message PIN is unavailable", "pin_unavailable");
  }
  return pepper;
}

function pinVerifier(uid: string, pinSalt: string, pin: string): string {
  return createHmac("sha256", messagePinPepper())
    .update(`${uid}\0${pinSalt}\0${pin}`, "utf8")
    .digest("base64");
}

function sameSecret(left: string, right: string): boolean {
  const a = Buffer.from(left, "base64");
  const b = Buffer.from(right, "base64");
  return a.length === b.length && timingSafeEqual(a, b);
}

function recordIsActive(data: Record<string, unknown>): data is MessagePinRecord {
  return data.version === PIN_VERSION &&
    data.status === "active" &&
    Number.isInteger(data.attempts) &&
    Number(data.attempts) >= 0 &&
    Number(data.attempts) < PIN_ATTEMPT_LIMIT &&
    typeof data.pinSalt === "string" &&
    typeof data.pinVerifier === "string" &&
    typeof data.publicKey === "string" &&
    typeof data.serverShare === "string" &&
    Boolean(data.backup) &&
    typeof data.backup === "object";
}

function pinRef(db: Firestore, uid: string) {
  return db.collection(PIN_COLLECTION).doc(uid);
}

function userRef(db: Firestore, uid: string) {
  return db.collection("users").doc(uid);
}

function lockedResult(): MessagePinUnlockResult {
  return { status: "locked", attemptsRemaining: 0 };
}

export async function getMessagePinStatus(
  db: Firestore,
  authUid: string
): Promise<MessagePinStatus> {
  const uid = requireUid(authUid);
  const snap = await pinRef(db, uid).get();
  if (!snap.exists) return { status: "none" };
  const data = snap.data() || {};
  if (data.status === "locked") return { status: "locked", attemptsRemaining: 0 };
  if (!recordIsActive(data)) return { status: "locked", attemptsRemaining: 0 };
  return {
    status: "active",
    attemptsRemaining: PIN_ATTEMPT_LIMIT - Number(data.attempts),
  };
}

export async function enrollMessagePin(
  db: Firestore,
  authUid: string,
  payload: unknown
): Promise<Extract<MessagePinStatus, { status: "active" }>> {
  const uid = requireUid(authUid);
  const input = requireRecord(payload, "payload");
  const pin = requirePin(input.pin);
  const publicKey = decodeBase64(input.publicKey, "publicKey", { exactBytes: PUBLIC_KEY_BYTES });
  const backup = validateBackup(input.backup);
  const serverShare = decodeBase64(input.serverShare, "serverShare", {
    url: true,
    exactBytes: SERVER_SHARE_BYTES,
  });
  const pinSalt = randomBytes(PIN_SALT_BYTES).toString("base64");
  const verifier = pinVerifier(uid, pinSalt, pin);
  const recoveryRef = pinRef(db, uid);

  await db.runTransaction(async (tx) => {
    const [existing, user] = await Promise.all([tx.get(recoveryRef), tx.get(userRef(db, uid))]);
    if (existing.exists) {
      const status = existing.data()?.status;
      if (status === "locked") {
        throw new MessagePinError(409, "Message PIN recovery is permanently locked", "pin_locked");
      }
      throw new MessagePinError(409, "Message PIN recovery is already enrolled", "pin_exists");
    }
    const existingPublicKey = user.data()?.e2eePublicKey;
    if (typeof existingPublicKey === "string" && existingPublicKey && existingPublicKey !== publicKey) {
      throw new MessagePinError(
        409,
        "This device does not have the account's current message key.",
        "message_key_mismatch"
      );
    }

    tx.set(recoveryRef, {
      version: PIN_VERSION,
      status: "active",
      attempts: 0,
      pinSalt,
      pinVerifier: verifier,
      publicKey,
      backup,
      serverShare,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.set(userRef(db, uid), {
      e2eePublicKey: publicKey,
      e2eePrivateKeyBackup: FieldValue.delete(),
      e2eePasskeyBackup: FieldValue.delete(),
      e2eeKeySecret: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  });

  return { status: "active", attemptsRemaining: PIN_ATTEMPT_LIMIT };
}

export async function unlockMessagePin(
  db: Firestore,
  authUid: string,
  payload: unknown
): Promise<MessagePinUnlockResult> {
  const uid = requireUid(authUid);
  const input = requireRecord(payload, "payload");
  const pin = requirePin(input.pin);
  const recoveryRef = pinRef(db, uid);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(recoveryRef);
    if (!snap.exists) return { status: "none" };
    const data = snap.data() || {};
    if (data.status === "locked") return lockedResult();
    if (!recordIsActive(data)) {
      tx.set(recoveryRef, {
        version: PIN_VERSION,
        status: "locked",
        attempts: PIN_ATTEMPT_LIMIT,
        lockedAt: FieldValue.serverTimestamp(),
      });
      return lockedResult();
    }

    const expected = pinVerifier(uid, data.pinSalt, pin);
    if (!sameSecret(expected, data.pinVerifier)) {
      const attempts = Number(data.attempts) + 1;
      if (attempts >= PIN_ATTEMPT_LIMIT) {
        // Replace the document so no secret, verifier, or backup survives the
        // terminal failed attempt. Existing message ciphertext is untouched.
        tx.set(recoveryRef, {
          version: PIN_VERSION,
          status: "locked",
          attempts: PIN_ATTEMPT_LIMIT,
          lockedAt: FieldValue.serverTimestamp(),
        });
        return lockedResult();
      }
      tx.update(recoveryRef, {
        attempts,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { status: "invalid", attemptsRemaining: PIN_ATTEMPT_LIMIT - attempts };
    }

    tx.update(recoveryRef, {
      attempts: 0,
      updatedAt: FieldValue.serverTimestamp(),
      lastUnlockedAt: FieldValue.serverTimestamp(),
    });
    return {
      status: "unlocked",
      publicKey: data.publicKey,
      backup: data.backup,
      serverShare: data.serverShare,
      attemptsRemaining: PIN_ATTEMPT_LIMIT,
    };
  });
}
