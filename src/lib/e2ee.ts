import type {
  E2EEPrivateKeyBackup,
  E2EEPasskeyBackup,
  MessagePinBackup,
  MessagePinUnlockResult,
} from "@/types";

function ensureBrowserCrypto() {
  if (typeof window === "undefined" || !window.crypto?.subtle) {
    throw new Error("WebCrypto is only available in the browser");
  }
  return window.crypto;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error("Invalid server share.");
  }
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  return base64ToBytes(padded);
}

function normalizeServerShare(value: string | Uint8Array): Uint8Array {
  const bytes = typeof value === "string" ? base64UrlToBytes(value) : new Uint8Array(value);
  if (bytes.byteLength !== MESSAGE_PIN_SERVER_SHARE_BYTES) {
    throw new Error("Invalid server share.");
  }
  return bytes;
}

/** Encode the opaque server escrow share for the authenticated DB API. */
export function encodeMessagePinServerShare(value: Uint8Array): string {
  return bytesToBase64Url(normalizeServerShare(value));
}

/** Decode and validate a server escrow share returned by the authenticated DB API. */
export function decodeMessagePinServerShare(value: string): Uint8Array {
  return normalizeServerShare(value);
}

function bytesToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

const privateKeyStorageKey = (uid: string) => `ncsm_e2ee_private_${uid}`;
const publicKeyStorageKey = (uid: string) => `ncsm_e2ee_public_${uid}`;
const keyRingStorageKey = (uid: string) => `ncsm_e2ee_keyring_${uid}`;
const MAX_LOCAL_KEY_HISTORY = 8;
const BACKUP_VERSION = 1;
const BACKUP_ALGORITHM = "PBKDF2-AES-GCM";
const BACKUP_PBKDF2_ITERATIONS = 310_000;
const BACKUP_MIN_PASSPHRASE_LENGTH = 8;
const BACKUP_MIN_ITERATIONS = 310_000;
const BACKUP_MAX_ITERATIONS = 1_000_000;
const MESSAGE_PIN_BACKUP_VERSION = 1;
const MESSAGE_PIN_SERVER_SHARE_BYTES = 32;
const MESSAGE_PIN_KEY_HISTORY = MAX_LOCAL_KEY_HISTORY + 1;
const MESSAGE_PIN_PROTOCOL_INFO = "NCSM message PIN escrow v1";

type StoredE2EEKey = {
  publicKey: string;
  privateJwk: JsonWebKey;
  createdAt: number;
};

type BackupCipherPayload = {
  privateJwk: JsonWebKey;
  publicKey: string;
};

type EnsureLocalE2EEOptions = {
  allowGenerate?: boolean;
};

type PrivateKeyPayload = {
  privateJwk: JsonWebKey;
  publicKey: string;
};

type InMemoryE2EEKeyMaterial = {
  current: PrivateKeyPayload;
  keyRing: StoredE2EEKey[];
};

type MessagePinCipherPayload = {
  version: 1;
  current: PrivateKeyPayload;
  historical: StoredE2EEKey[];
};

export type MessagePinPasskey = {
  credentialId: string;
  prfSalt: string;
  secret: Uint8Array;
};

export type MessagePinBundle = {
  publicKey: string;
  backup: MessagePinBackup;
  /** URL-safe base64 encoded 32-byte server escrow share. */
  serverShare: string;
};

export type E2EERestoreOptions = {
  /** Reject a stale/rotated backup before writing any local key material. */
  expectedPublicKey?: string;
  /** Abort the commit when the owning UI session has ended. */
  canCommit?: () => boolean;
};

const inMemoryE2EEKeyMaterial = new Map<string, InMemoryE2EEKeyMaterial>();

function readKeyRing(uid: string): StoredE2EEKey[] {
  if (typeof window === "undefined") return [];
  const raw = window.localStorage.getItem(keyRingStorageKey(uid));
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];

    return parsed
      .map((row) => {
        if (!row || typeof row !== "object") return null;
        const item = row as {
          publicKey?: unknown;
          privateJwk?: unknown;
          createdAt?: unknown;
        };
        if (typeof item.publicKey !== "string" || !item.publicKey) return null;
        if (!item.privateJwk || typeof item.privateJwk !== "object") return null;
        return {
          publicKey: item.publicKey,
          privateJwk: item.privateJwk as JsonWebKey,
          createdAt:
            typeof item.createdAt === "number" && Number.isFinite(item.createdAt)
              ? item.createdAt
              : Date.now(),
        };
      })
      .filter((item): item is StoredE2EEKey => Boolean(item))
      .slice(0, MAX_LOCAL_KEY_HISTORY);
  } catch {
    return [];
  }
}

function writeKeyRing(uid: string, entries: StoredE2EEKey[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    keyRingStorageKey(uid),
    JSON.stringify(entries.slice(0, MAX_LOCAL_KEY_HISTORY))
  );
}

function memoryKeyRingEntries(
  current: PrivateKeyPayload,
  entries: StoredE2EEKey[] = []
): StoredE2EEKey[] {
  const seen = new Set<string>();
  const result: StoredE2EEKey[] = [];
  for (const entry of [
    { publicKey: current.publicKey, privateJwk: current.privateJwk, createdAt: Date.now() },
    ...entries,
  ]) {
    if (seen.has(entry.publicKey)) continue;
    seen.add(entry.publicKey);
    result.push(entry);
    if (result.length >= MESSAGE_PIN_KEY_HISTORY) break;
  }
  return result;
}

function installInMemoryKeyMaterial(
  uid: string,
  current: PrivateKeyPayload,
  entries: StoredE2EEKey[] = []
): void {
  inMemoryE2EEKeyMaterial.set(uid, {
    current,
    keyRing: memoryKeyRingEntries(current, entries),
  });
}

function removePlaintextLocalKeyMaterial(uid: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(privateKeyStorageKey(uid));
  window.localStorage.removeItem(publicKeyStorageKey(uid));
  window.localStorage.removeItem(keyRingStorageKey(uid));
}

/**
 * Drop the in-memory PIN keyring. This does not touch legacy localStorage
 * material; callers should use it when ending a PIN-unlocked session.
 */
export function clearInMemoryE2EEKeyring(uid: string): void {
  inMemoryE2EEKeyMaterial.delete(uid);
}

/** Alias used by the message-encryption hook. */
export function clearMessagePinKeys(uid: string): void {
  clearInMemoryE2EEKeyring(uid);
}

export function hasMessagePinKeys(uid: string): boolean {
  return Boolean(inMemoryE2EEKeyMaterial.get(uid)?.current);
}

function readEffectiveKeyRing(uid: string): StoredE2EEKey[] {
  return inMemoryE2EEKeyMaterial.get(uid)?.keyRing || readKeyRing(uid);
}

function upsertKeyRingEntry(uid: string, publicKey: string, privateJwk: JsonWebKey): void {
  const memory = inMemoryE2EEKeyMaterial.get(uid);
  if (memory) {
    const current = memory.current.publicKey === publicKey
      ? memory.current
      : { privateJwk, publicKey };
    memory.current = current;
    memory.keyRing = memoryKeyRingEntries(current, memory.keyRing);
    return;
  }
  // Re-read immediately before write to minimize the race window across tabs.
  // localStorage is synchronous and same-origin, so this read-then-write is atomic
  // within a single tab. Cross-tab races are handled by the storage event listener
  // which triggers re-reads when another tab writes.
  const existing = readKeyRing(uid).filter((entry) => entry.publicKey !== publicKey);
  existing.unshift({ publicKey, privateJwk, createdAt: Date.now() });
  writeKeyRing(uid, existing);
}

// Listen for cross-tab localStorage changes to the key ring.
// When another tab writes a key ring entry, we re-read and merge to avoid
// losing updates from concurrent tabs.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    // Only react to key ring changes
    if (!event.key || !event.key.startsWith("ncsm_e2ee_keyring_")) return;
    if (!event.newValue) return;

    // Extract uid from the storage key
    const uid = event.key.replace("ncsm_e2ee_keyring_", "");
    if (!uid) return;

    // Re-read the current private/public keys from localStorage and ensure
    // they're present in the updated key ring (merge strategy).
    const privateRaw = window.localStorage.getItem(privateKeyStorageKey(uid));
    const publicRaw = window.localStorage.getItem(publicKeyStorageKey(uid));
    if (privateRaw && publicRaw) {
      try {
        const currentJwk = JSON.parse(privateRaw) as JsonWebKey;
        // Re-read the key ring that the other tab just wrote
        const ring = readKeyRing(uid);
        const alreadyPresent = ring.some((entry) => entry.publicKey === publicRaw);
        if (!alreadyPresent) {
          // Merge our local key into the ring the other tab wrote
          ring.unshift({ publicKey: publicRaw, privateJwk: currentJwk, createdAt: Date.now() });
          writeKeyRing(uid, ring);
        }
      } catch {
        // Ignore parse errors from corrupted localStorage
      }
    }
  });
}

async function importPrivateJwk(jwk: JsonWebKey): Promise<CryptoKey> {
  const crypto = ensureBrowserCrypto();
  return crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveBits"]
  );
}

async function importPublicRaw(raw: Uint8Array): Promise<CryptoKey> {
  const crypto = ensureBrowserCrypto();
  return crypto.subtle.importKey(
    "raw",
    bytesToArrayBuffer(raw),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );
}

async function deriveAesKey(privateKey: CryptoKey, peerPublicRaw: Uint8Array): Promise<CryptoKey> {
  const crypto = ensureBrowserCrypto();
  const peerPublicKey = await importPublicRaw(peerPublicRaw);
  const bits = await crypto.subtle.deriveBits(
    { name: "ECDH", public: peerPublicKey },
    privateKey,
    256
  );
  return crypto.subtle.importKey("raw", bits, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

function validatePassphrase(passphrase: string): string {
  const normalized = passphrase.normalize("NFKC");
  if (normalized.length < BACKUP_MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Passphrase must be at least ${BACKUP_MIN_PASSPHRASE_LENGTH} characters.`);
  }
  return normalized;
}

function isValidBackupDate(value: Date | undefined): value is Date {
  return value instanceof Date && Number.isFinite(value.getTime());
}

function parseBackupEnvelope(backup: E2EEPrivateKeyBackup): {
  salt: Uint8Array;
  iv: Uint8Array;
  iterations: number;
  ciphertext: Uint8Array;
} {
  if (backup.algorithm !== BACKUP_ALGORITHM || backup.version !== BACKUP_VERSION) {
    throw new Error("Unsupported encrypted key backup format.");
  }

  const iterations = Math.trunc(backup.iterations);
  if (
    !Number.isFinite(iterations) ||
    iterations < BACKUP_MIN_ITERATIONS ||
    iterations > BACKUP_MAX_ITERATIONS
  ) {
    throw new Error("Invalid encrypted key backup metadata.");
  }

  if (!backup.salt || !backup.iv || !backup.ciphertext) {
    throw new Error("Encrypted key backup is incomplete.");
  }

  try {
    return {
      salt: base64ToBytes(backup.salt),
      iv: base64ToBytes(backup.iv),
      iterations,
      ciphertext: base64ToBytes(backup.ciphertext),
    };
  } catch {
    throw new Error("Encrypted key backup is corrupted.");
  }
}

function parseBackupCipherPayload(value: unknown): BackupCipherPayload | null {
  if (!isRecord(value)) return null;
  if (!isRecord(value.privateJwk) || typeof value.publicKey !== "string" || !value.publicKey.trim()) {
    return null;
  }
  return {
    privateJwk: value.privateJwk as JsonWebKey,
    publicKey: value.publicKey,
  };
}

async function deriveBackupAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const crypto = ensureBrowserCrypto();
  const passphraseKey = await crypto.subtle.importKey(
    "raw",
    bytesToArrayBuffer(new TextEncoder().encode(passphrase)),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: bytesToArrayBuffer(salt),
      iterations,
    },
    passphraseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export function hasLocalE2EEKeyPair(uid: string): boolean {
  if (typeof window === "undefined") return false;
  if (inMemoryE2EEKeyMaterial.has(uid)) return true;
  const privateRaw = window.localStorage.getItem(privateKeyStorageKey(uid));
  const publicRaw = window.localStorage.getItem(publicKeyStorageKey(uid));
  return Boolean(privateRaw && publicRaw);
}

export async function ensureLocalE2EEKeyPair(
  uid: string,
  options: EnsureLocalE2EEOptions = {}
): Promise<{ publicKey: string } | null> {
  ensureBrowserCrypto();
  const allowGenerate = options.allowGenerate !== false;
  const memory = inMemoryE2EEKeyMaterial.get(uid);
  if (memory) return { publicKey: memory.current.publicKey };
  const existingPrivate = window.localStorage.getItem(privateKeyStorageKey(uid));
  const existingPublic = window.localStorage.getItem(publicKeyStorageKey(uid));
  if (existingPrivate && existingPublic) {
    try {
      upsertKeyRingEntry(uid, existingPublic, JSON.parse(existingPrivate) as JsonWebKey);
      return { publicKey: existingPublic };
    } catch {
      // Fall through to keyring fallback or regeneration.
    }
  }

  const keyRing = readKeyRing(uid);
  if (keyRing.length > 0) {
    const latest = keyRing[0];
    window.localStorage.setItem(privateKeyStorageKey(uid), JSON.stringify(latest.privateJwk));
    window.localStorage.setItem(publicKeyStorageKey(uid), latest.publicKey);
    return { publicKey: latest.publicKey };
  }

  if (!allowGenerate) {
    return null;
  }

  const pair = await window.crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );
  const privateJwk = await window.crypto.subtle.exportKey("jwk", pair.privateKey);
  const publicRaw = new Uint8Array(await window.crypto.subtle.exportKey("raw", pair.publicKey));
  const publicKey = bytesToBase64(publicRaw);

  window.localStorage.setItem(privateKeyStorageKey(uid), JSON.stringify(privateJwk));
  window.localStorage.setItem(publicKeyStorageKey(uid), publicKey);
  upsertKeyRingEntry(uid, publicKey, privateJwk);

  return { publicKey };
}

export async function createEncryptedPrivateKeyBackup(
  uid: string,
  passphrase: string,
  previousBackup?: E2EEPrivateKeyBackup
): Promise<{ publicKey: string; backup: E2EEPrivateKeyBackup }> {
  const crypto = ensureBrowserCrypto();
  const normalizedPassphrase = validatePassphrase(passphrase);
  const ensured = await ensureLocalE2EEKeyPair(uid, { allowGenerate: true });
  if (!ensured) {
    throw new Error("Unable to initialize encryption keys.");
  }

  const privateRaw = window.localStorage.getItem(privateKeyStorageKey(uid));
  if (!privateRaw) {
    throw new Error("Missing private key.");
  }

  let privateJwk: JsonWebKey;
  try {
    privateJwk = JSON.parse(privateRaw) as JsonWebKey;
  } catch {
    throw new Error("Invalid private key data.");
  }

  await importPrivateJwk(privateJwk);

  const payload: BackupCipherPayload = {
    privateJwk,
    publicKey: ensured.publicKey,
  };
  const encodedPayload = new TextEncoder().encode(JSON.stringify(payload));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const backupKey = await deriveBackupAesKey(normalizedPassphrase, salt, BACKUP_PBKDF2_ITERATIONS);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: bytesToArrayBuffer(iv) },
      backupKey,
      bytesToArrayBuffer(encodedPayload)
    )
  );

  const now = new Date();
  const createdAt = isValidBackupDate(previousBackup?.createdAt) ? previousBackup.createdAt : now;
  return {
    publicKey: ensured.publicKey,
    backup: {
      version: BACKUP_VERSION,
      algorithm: BACKUP_ALGORITHM,
      iterations: BACKUP_PBKDF2_ITERATIONS,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(ciphertext),
      createdAt,
      updatedAt: now,
    },
  };
}

export async function restoreLocalE2EEKeyPairFromBackup(
  uid: string,
  backup: E2EEPrivateKeyBackup,
  passphrase: string,
  options: E2EERestoreOptions = {}
): Promise<{ publicKey: string }> {
  const crypto = ensureBrowserCrypto();
  const normalizedPassphrase = validatePassphrase(passphrase);
  const parsedBackup = parseBackupEnvelope(backup);
  const backupKey = await deriveBackupAesKey(
    normalizedPassphrase,
    parsedBackup.salt,
    parsedBackup.iterations
  );

  let decrypted: Uint8Array;
  try {
    decrypted = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bytesToArrayBuffer(parsedBackup.iv) },
        backupKey,
        bytesToArrayBuffer(parsedBackup.ciphertext)
      )
    );
  } catch {
    throw new Error("Invalid passphrase.");
  }

  let parsedPayload: unknown;
  try {
    parsedPayload = JSON.parse(new TextDecoder().decode(decrypted)) as unknown;
  } catch {
    throw new Error("Encrypted key backup payload is corrupted.");
  }

  const backupPayload = parseBackupCipherPayload(parsedPayload);
  if (!backupPayload) {
    throw new Error("Encrypted key backup payload is invalid.");
  }

  await importPrivateJwk(backupPayload.privateJwk);
  if (options.expectedPublicKey && backupPayload.publicKey !== options.expectedPublicKey) {
    throw new Error("This backup uses a different key. Move your messages from the device that has your current key.");
  }
  if (options.canCommit && !options.canCommit()) {
    throw new Error("Encryption session ended.");
  }
  window.localStorage.setItem(privateKeyStorageKey(uid), JSON.stringify(backupPayload.privateJwk));
  window.localStorage.setItem(publicKeyStorageKey(uid), backupPayload.publicKey);
  upsertKeyRingEntry(uid, backupPayload.publicKey, backupPayload.privateJwk);

  return { publicKey: backupPayload.publicKey };
}

// ─── Recovery code + secret-wrapped backups ──────────────
//
// The private key is wrapped two ways so any device can recover it without a
// remembered password, while the unlocking secret never reaches the server:
//   • Passkey (WebAuthn PRF): a high-entropy secret derived from the device
//     authenticator wraps the key directly with AES-GCM.
//   • Recovery code: a high-entropy code shown once at setup, run through
//     PBKDF2 (the existing E2EEPrivateKeyBackup path).

const RECOVERY_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base32
const RECOVERY_CODE_GROUPS = 4;
const RECOVERY_CODE_GROUP_LEN = 5;
const PASSKEY_BACKUP_VERSION = 1;
const PASSKEY_BACKUP_ALGORITHM = "AES-GCM";

/** Human-savable, high-entropy recovery code (~100 bits). Groups for legibility. */
export function generateRecoveryCode(): string {
  const crypto = ensureBrowserCrypto();
  const total = RECOVERY_CODE_GROUPS * RECOVERY_CODE_GROUP_LEN;
  const bytes = crypto.getRandomValues(new Uint8Array(total));
  const chars: string[] = [];
  for (let i = 0; i < total; i += 1) {
    chars.push(RECOVERY_CODE_ALPHABET[bytes[i] & 31]);
  }
  const groups: string[] = [];
  for (let i = 0; i < RECOVERY_CODE_GROUPS; i += 1) {
    groups.push(chars.slice(i * RECOVERY_CODE_GROUP_LEN, (i + 1) * RECOVERY_CODE_GROUP_LEN).join(""));
  }
  return groups.join("-");
}

/** Normalize user-entered recovery codes: strip separators/whitespace, uppercase. */
export function normalizeRecoveryCode(value: string): string {
  return value.replace(/[\s-]/g, "").toUpperCase();
}

async function readLocalPayload(uid: string): Promise<PrivateKeyPayload | null> {
  if (typeof window === "undefined") return null;
  const memory = inMemoryE2EEKeyMaterial.get(uid);
  if (memory) return memory.current;
  const privateRaw = window.localStorage.getItem(privateKeyStorageKey(uid));
  const publicRaw = window.localStorage.getItem(publicKeyStorageKey(uid));
  if (!privateRaw || !publicRaw) return null;
  try {
    return { privateJwk: JSON.parse(privateRaw) as JsonWebKey, publicKey: publicRaw };
  } catch {
    return null;
  }
}

function writeLocalPayload(uid: string, payload: PrivateKeyPayload): void {
  if (typeof window === "undefined") return;
  if (inMemoryE2EEKeyMaterial.has(uid)) {
    installInMemoryKeyMaterial(uid, payload, inMemoryE2EEKeyMaterial.get(uid)?.keyRing);
    return;
  }
  window.localStorage.setItem(privateKeyStorageKey(uid), JSON.stringify(payload.privateJwk));
  window.localStorage.setItem(publicKeyStorageKey(uid), payload.publicKey);
  upsertKeyRingEntry(uid, payload.publicKey, payload.privateJwk);
}

/**
 * Force-generate a brand new key pair, replacing whatever is stored locally.
 * Used when migrating accounts whose old keys were exposed (key rotation).
 */
export async function regenerateLocalE2EEKeyPair(uid: string): Promise<{ publicKey: string }> {
  const crypto = ensureBrowserCrypto();
  const pair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );
  const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const publicKey = bytesToBase64(publicRaw);
  writeLocalPayload(uid, { privateJwk, publicKey });
  return { publicKey };
}

/** AES-GCM wrap of the local private-key payload using a raw high-entropy secret. */
export async function wrapLocalKeyWithSecret(
  uid: string,
  secret: Uint8Array
): Promise<{ iv: string; ciphertext: string }> {
  const crypto = ensureBrowserCrypto();
  const payload = await readLocalPayload(uid);
  if (!payload) {
    throw new Error("No local key to back up.");
  }
  const aesKey = await crypto.subtle.importKey(
    "raw",
    bytesToArrayBuffer(secret),
    { name: "AES-GCM" },
    false,
    ["encrypt"]
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: bytesToArrayBuffer(iv) },
      aesKey,
      bytesToArrayBuffer(encoded)
    )
  );
  return { iv: bytesToBase64(iv), ciphertext: bytesToBase64(ciphertext) };
}

/** Restore the local key pair from a secret-wrapped (passkey) backup. */
export async function restoreLocalKeyWithSecret(
  uid: string,
  backup: E2EEPasskeyBackup,
  secret: Uint8Array,
  options: E2EERestoreOptions = {}
): Promise<{ publicKey: string }> {
  const crypto = ensureBrowserCrypto();
  if (backup.algorithm !== PASSKEY_BACKUP_ALGORITHM || backup.version !== PASSKEY_BACKUP_VERSION) {
    throw new Error("Unsupported passkey backup format.");
  }
  const aesKey = await crypto.subtle.importKey(
    "raw",
    bytesToArrayBuffer(secret),
    { name: "AES-GCM" },
    false,
    ["decrypt"]
  );
  let decrypted: Uint8Array;
  try {
    decrypted = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bytesToArrayBuffer(base64ToBytes(backup.iv)) },
        aesKey,
        bytesToArrayBuffer(base64ToBytes(backup.ciphertext))
      )
    );
  } catch {
    throw new Error("Could not unlock keys with this device.");
  }
  const payload = parseBackupCipherPayload(JSON.parse(new TextDecoder().decode(decrypted)));
  if (!payload) {
    throw new Error("Passkey backup payload is invalid.");
  }
  await importPrivateJwk(payload.privateJwk);
  if (options.expectedPublicKey && payload.publicKey !== options.expectedPublicKey) {
    throw new Error("This backup uses a different key. Move your messages from the device that has your current key.");
  }
  if (options.canCommit && !options.canCommit()) {
    throw new Error("Encryption session ended.");
  }
  writeLocalPayload(uid, payload);
  return { publicKey: payload.publicKey };
}

function validateMessagePinBackup(backup: MessagePinBackup): MessagePinBackup {
  if (
    !backup ||
    backup.version !== MESSAGE_PIN_BACKUP_VERSION ||
    typeof backup.credentialId !== "string" ||
    !backup.credentialId ||
    typeof backup.prfSalt !== "string" ||
    !backup.prfSalt ||
    typeof backup.iv !== "string" ||
    typeof backup.ciphertext !== "string" ||
    !backup.ciphertext
  ) {
    throw new Error("Unsupported message PIN backup format.");
  }

  let iv: Uint8Array;
  try {
    iv = base64ToBytes(backup.iv);
    base64ToBytes(backup.ciphertext);
  } catch {
    throw new Error("Message PIN backup is corrupted.");
  }
  if (iv.byteLength !== 12) throw new Error("Message PIN backup is corrupted.");
  return backup;
}

function messagePinAdditionalData(backup: MessagePinBackup): ArrayBuffer {
  return bytesToArrayBuffer(
    new TextEncoder().encode(
      `${MESSAGE_PIN_PROTOCOL_INFO}|${backup.version}|${backup.credentialId}|${backup.prfSalt}`
    )
  );
}

async function deriveMessagePinAesKey(
  prfSecret: Uint8Array,
  serverShare: Uint8Array
): Promise<CryptoKey> {
  const crypto = ensureBrowserCrypto();
  if (prfSecret.byteLength < 16) throw new Error("Invalid passkey secret.");
  const hkdfKey = await crypto.subtle.importKey(
    "raw",
    bytesToArrayBuffer(prfSecret),
    "HKDF",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: bytesToArrayBuffer(serverShare),
      info: bytesToArrayBuffer(new TextEncoder().encode(MESSAGE_PIN_PROTOCOL_INFO)),
    },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

function parseMessagePinKeyEntry(value: unknown): StoredE2EEKey | null {
  if (!isRecord(value)) return null;
  if (typeof value.publicKey !== "string" || !value.publicKey.trim()) return null;
  if (!isRecord(value.privateJwk)) return null;
  return {
    publicKey: value.publicKey,
    privateJwk: value.privateJwk as JsonWebKey,
    createdAt:
      typeof value.createdAt === "number" && Number.isFinite(value.createdAt)
        ? value.createdAt
        : Date.now(),
  };
}

function parseMessagePinCipherPayload(value: unknown): MessagePinCipherPayload | null {
  if (!isRecord(value) || value.version !== MESSAGE_PIN_BACKUP_VERSION) return null;
  const current = parseBackupCipherPayload(value.current);
  if (!current || !Array.isArray(value.historical)) return null;
  const historical = value.historical
    .map(parseMessagePinKeyEntry)
    .filter((entry): entry is StoredE2EEKey => Boolean(entry));
  if (
    historical.length !== value.historical.length ||
    historical.length > MAX_LOCAL_KEY_HISTORY
  ) return null;
  return {
    version: MESSAGE_PIN_BACKUP_VERSION,
    current,
    historical: memoryKeyRingEntries(current, historical).slice(1),
  };
}

async function generateEphemeralKeyPayload(): Promise<PrivateKeyPayload> {
  const crypto = ensureBrowserCrypto();
  const pair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );
  const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return { privateJwk, publicKey: bytesToBase64(publicRaw) };
}

async function readMessagePinKeyMaterial(
  uid: string,
  publicKeyHint?: string
): Promise<{ current: PrivateKeyPayload; historical: StoredE2EEKey[] }> {
  const memory = inMemoryE2EEKeyMaterial.get(uid);
  if (memory) {
    if (publicKeyHint && memory.current.publicKey !== publicKeyHint) {
      throw new Error("This account's current encryption key is unavailable.");
    }
    return {
      current: memory.current,
      historical: memory.keyRing.filter((entry) => entry.publicKey !== memory.current.publicKey).slice(0, MAX_LOCAL_KEY_HISTORY),
    };
  }

  let current = await readLocalPayload(uid);
  if (!current) {
    // A key-ring-only legacy account is recoverable without generating a new
    // identity; ensureLocalE2EEKeyPair may hydrate that existing key locally.
    await ensureLocalE2EEKeyPair(uid, { allowGenerate: false });
    current = await readLocalPayload(uid);
  }
  if (!current) {
    if (publicKeyHint) {
      throw new Error("This account's current encryption key is unavailable.");
    }
    current = await generateEphemeralKeyPayload();
    return { current, historical: [] };
  }
  if (publicKeyHint && current.publicKey !== publicKeyHint) {
    throw new Error("This account's current encryption key is unavailable.");
  }
  await importPrivateJwk(current.privateJwk);
  return {
    current,
    historical: readKeyRing(uid)
      .filter((entry) => entry.publicKey !== current.publicKey)
      .slice(0, MAX_LOCAL_KEY_HISTORY),
  };
}

/**
 * Prepare a PIN escrow backup without mutating localStorage. Fresh accounts
 * receive an ephemeral key pair here; it becomes active only when
 * restoreMessagePinBackup is called after the server enrollment succeeds.
 */
export async function prepareMessagePinBackup(
  uid: string,
  passkey: MessagePinPasskey,
  publicKeyHint?: string
): Promise<MessagePinBundle> {
  const crypto = ensureBrowserCrypto();
  const material = await readMessagePinKeyMaterial(uid, publicKeyHint);
  const serverShareBytes = crypto.getRandomValues(new Uint8Array(MESSAGE_PIN_SERVER_SHARE_BYTES));
  const serverShare = encodeMessagePinServerShare(serverShareBytes);
  const backup: MessagePinBackup = {
    version: MESSAGE_PIN_BACKUP_VERSION,
    credentialId: passkey.credentialId,
    prfSalt: passkey.prfSalt,
    iv: "",
    ciphertext: "",
  };
  const payload: MessagePinCipherPayload = {
    version: MESSAGE_PIN_BACKUP_VERSION,
    current: material.current,
    historical: material.historical,
  };
  const key = await deriveMessagePinAesKey(passkey.secret, serverShareBytes);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv: bytesToArrayBuffer(iv),
        additionalData: messagePinAdditionalData(backup),
      },
      key,
      bytesToArrayBuffer(new TextEncoder().encode(JSON.stringify(payload)))
    )
  );
  return {
    publicKey: material.current.publicKey,
    serverShare,
    backup: {
      ...backup,
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(ciphertext),
    },
  };
}

/**
 * Decrypt and activate a PIN bundle after server enrollment or a successful
 * PIN unlock. The resulting current key and historical ring live only in
 * memory; legacy plaintext localStorage is removed after all keys validate.
 */
export async function restoreMessagePinBackup(
  uid: string,
  bundle: MessagePinBundle | Extract<MessagePinUnlockResult, { status: "unlocked" }>,
  prfSecret: Uint8Array,
  canCommit?: () => boolean
): Promise<{ publicKey: string } | null> {
  const crypto = ensureBrowserCrypto();
  const backup = validateMessagePinBackup(bundle.backup);
  const serverShare = normalizeServerShare(bundle.serverShare);
  const key = await deriveMessagePinAesKey(prfSecret, serverShare);
  let decrypted: Uint8Array;
  try {
    decrypted = new Uint8Array(
      await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: bytesToArrayBuffer(base64ToBytes(backup.iv)),
          additionalData: messagePinAdditionalData(backup),
        },
        key,
        bytesToArrayBuffer(base64ToBytes(backup.ciphertext))
      )
    );
  } catch {
    throw new Error("Could not unlock message keys.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(decrypted)) as unknown;
  } catch {
    throw new Error("Message PIN backup is corrupted.");
  }
  const payload = parseMessagePinCipherPayload(parsed);
  if (!payload || payload.current.publicKey !== bundle.publicKey) {
    throw new Error("Message PIN backup is invalid.");
  }

  // Validate every historical key before changing either memory or storage.
  await importPrivateJwk(payload.current.privateJwk);
  for (const entry of payload.historical) await importPrivateJwk(entry.privateJwk);
  if (canCommit && !canCommit()) return null;

  installInMemoryKeyMaterial(uid, payload.current, payload.historical);
  if (canCommit && !canCommit()) {
    clearInMemoryE2EEKeyring(uid);
    return null;
  }
  removePlaintextLocalKeyMaterial(uid);
  return { publicKey: payload.current.publicKey };
}

async function getLocalPrivateKey(uid: string, ownPublicKeyHint?: string): Promise<CryptoKey> {
  await ensureLocalE2EEKeyPair(uid, { allowGenerate: false });

  if (ownPublicKeyHint) {
    const keyRing = readEffectiveKeyRing(uid);
    const matching = keyRing.find((entry) => entry.publicKey === ownPublicKeyHint);
    if (matching) {
      return importPrivateJwk(matching.privateJwk);
    }
  }

  const memory = inMemoryE2EEKeyMaterial.get(uid);
  if (memory) return importPrivateJwk(memory.current.privateJwk);

  const raw = window.localStorage.getItem(privateKeyStorageKey(uid));
  if (raw) {
    return importPrivateJwk(JSON.parse(raw) as JsonWebKey);
  }

  const keyRing = readEffectiveKeyRing(uid);
  if (keyRing.length > 0) {
    const latest = keyRing[0];
    window.localStorage.setItem(privateKeyStorageKey(uid), JSON.stringify(latest.privateJwk));
    window.localStorage.setItem(publicKeyStorageKey(uid), latest.publicKey);
    return importPrivateJwk(latest.privateJwk);
  }

  throw new Error("Missing private key");
}

export async function encryptForPeer(
  uid: string,
  peerPublicKeyBase64: string,
  plaintext: string
): Promise<{ ciphertext: string; iv: string; senderPublicKey: string }> {
  const crypto = ensureBrowserCrypto();
  const ensured = await ensureLocalE2EEKeyPair(uid, { allowGenerate: false });
  if (!ensured) {
    throw new Error("Unlock your message key to send encrypted text.");
  }
  const privateKey = await getLocalPrivateKey(uid, ensured.publicKey);
  const sharedKey = await deriveAesKey(privateKey, base64ToBytes(peerPublicKeyBase64));
  const ivBytes = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: bytesToArrayBuffer(ivBytes) },
      sharedKey,
      bytesToArrayBuffer(encoded)
    )
  );
  return {
    ciphertext: bytesToBase64(encrypted),
    iv: bytesToBase64(ivBytes),
    senderPublicKey: ensured.publicKey,
  };
}

export async function decryptFromPeer(
  uid: string,
  peerPublicKeyBase64: string,
  ciphertextBase64: string,
  ivBase64: string,
  ownPublicKeyHint?: string
): Promise<string> {
  const crypto = ensureBrowserCrypto();
  const privateKey = await getLocalPrivateKey(uid, ownPublicKeyHint);
  const sharedKey = await deriveAesKey(privateKey, base64ToBytes(peerPublicKeyBase64));
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytesToArrayBuffer(base64ToBytes(ivBase64)) },
    sharedKey,
    bytesToArrayBuffer(base64ToBytes(ciphertextBase64))
  );
  return new TextDecoder().decode(decrypted);
}
