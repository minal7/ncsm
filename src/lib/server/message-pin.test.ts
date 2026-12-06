import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  enrollMessagePin,
  getMessagePinStatus,
  MessagePinError,
  unlockMessagePin,
} from "./message-pin";
import { runDbOperation } from "./db-service";

type StoredDoc = Record<string, unknown>;

function clone(value: unknown): unknown {
  if (value && typeof value === "object") {
    if (Array.isArray(value)) return value.map(clone);
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clone(item)]));
  }
  return value;
}

function createMemoryFirestore() {
  const docs = new Map<string, StoredDoc>();
  let queue = Promise.resolve();

  const ref = (path: string) => ({
    id: path.split("/").pop() || "",
    path,
    get: async () => {
      const data = docs.get(path);
      return { exists: Boolean(data), data: () => (data ? clone(data) : undefined) };
    },
  });

  const collection = (name: string) => ({
    doc: (id: string) => ref(`${name}/${id}`),
  });

  const db = {
    collection,
    runTransaction: <T>(callback: (tx: unknown) => Promise<T>) => {
      const work = queue.then(async () => {
        const tx = {
          get: async (documentRef: { get: () => Promise<unknown> }) => documentRef.get(),
          set: (documentRef: { path: string }, value: StoredDoc, options?: { merge?: boolean }) => {
            const incoming = clone(value) as StoredDoc;
            if (options?.merge) {
              docs.set(documentRef.path, { ...(docs.get(documentRef.path) || {}), ...incoming });
            } else {
              docs.set(documentRef.path, incoming);
            }
          },
          update: (documentRef: { path: string }, value: StoredDoc) => {
            docs.set(documentRef.path, { ...(docs.get(documentRef.path) || {}), ...(clone(value) as StoredDoc) });
          },
        };
        return callback(tx);
      });
      queue = work.then(() => undefined, () => undefined);
      return work;
    },
    _docs: docs,
  } as unknown as Parameters<typeof getMessagePinStatus>[0] & { _docs: Map<string, StoredDoc> };

  return db;
}

const pepper = Buffer.alloc(32, 7).toString("base64");
const validPayload = {
  pin: "1234",
  publicKey: Buffer.alloc(65, 1).toString("base64"),
  backup: {
    version: 1,
    credentialId: Buffer.alloc(16, 2).toString("base64url"),
    prfSalt: Buffer.alloc(32, 3).toString("base64url"),
    iv: Buffer.alloc(12, 4).toString("base64"),
    ciphertext: Buffer.alloc(32, 5).toString("base64"),
  },
  serverShare: Buffer.alloc(32, 6).toString("base64url"),
};

const previousPepper = process.env.MESSAGE_PIN_PEPPER;
beforeEach(() => {
  process.env.MESSAGE_PIN_PEPPER = pepper;
});
afterAll(() => {
  if (previousPepper == null) delete process.env.MESSAGE_PIN_PEPPER;
  else process.env.MESSAGE_PIN_PEPPER = previousPepper;
});

describe("message PIN escrow", () => {
  it("enrolls atomically and exposes status without secret material", async () => {
    const db = createMemoryFirestore();
    const result = await enrollMessagePin(db, "user-1", validPayload);

    expect(result).toEqual({ status: "active", attemptsRemaining: 10 });
    expect(await getMessagePinStatus(db, "user-1")).toEqual({
      status: "active",
      attemptsRemaining: 10,
    });
    const record = db._docs.get("messagePinEscrows/user-1")!;
    expect(record).toHaveProperty("pinVerifier");
    expect(record).toHaveProperty("serverShare");
    expect(record).toHaveProperty("backup");
    expect(record).toMatchObject({ status: "active", attempts: 0 });
  });

  it("serializes concurrent failures and burns the escrow on the tenth wrong PIN", async () => {
    const db = createMemoryFirestore();
    await enrollMessagePin(db, "user-2", validPayload);

    const results = await Promise.all(
      Array.from({ length: 10 }, () => unlockMessagePin(db, "user-2", { pin: "9999" }))
    );
    expect(results.filter((item) => item.status === "invalid")).toHaveLength(9);
    expect(results.filter((item) => item.status === "locked")).toHaveLength(1);
    expect(await getMessagePinStatus(db, "user-2")).toEqual({ status: "locked", attemptsRemaining: 0 });

    const record = db._docs.get("messagePinEscrows/user-2")!;
    expect(record).toEqual(expect.objectContaining({ status: "locked", attempts: 10 }));
    expect(record).not.toHaveProperty("pinSalt");
    expect(record).not.toHaveProperty("pinVerifier");
    expect(record).not.toHaveProperty("serverShare");
    expect(record).not.toHaveProperty("backup");
    expect(await unlockMessagePin(db, "user-2", validPayload)).toEqual({
      status: "locked",
      attemptsRemaining: 0,
    });
    await expect(enrollMessagePin(db, "user-2", validPayload)).rejects.toMatchObject({
      code: "pin_locked",
      status: 409,
    });
  });

  it("returns the escrow only for a correct PIN and resets failed attempts", async () => {
    const db = createMemoryFirestore();
    await enrollMessagePin(db, "user-3", validPayload);
    expect(await unlockMessagePin(db, "user-3", { pin: "0000" })).toEqual({
      status: "invalid",
      attemptsRemaining: 9,
    });
    const unlocked = await unlockMessagePin(db, "user-3", { pin: "1234" });
    expect(unlocked).toMatchObject({
      status: "unlocked",
      publicKey: validPayload.publicKey,
      backup: validPayload.backup,
      serverShare: validPayload.serverShare,
      attemptsRemaining: 10,
    });
    expect(await getMessagePinStatus(db, "user-3")).toEqual({
      status: "active",
      attemptsRemaining: 10,
    });
  });

  it("does not enroll from a stale device key", async () => {
    const db = createMemoryFirestore();
    db._docs.set("users/user-5", { e2eePublicKey: Buffer.alloc(65, 9).toString("base64") });
    await expect(enrollMessagePin(db, "user-5", validPayload)).rejects.toMatchObject({
      code: "message_key_mismatch",
      status: 409,
    });
    expect(await getMessagePinStatus(db, "user-5")).toEqual({ status: "none" });
  });

  it("blocks legacy backup restoration once PIN escrow owns recovery", async () => {
    const db = createMemoryFirestore();
    db._docs.set("messagePinEscrows/user-6", { status: "active", attempts: 0 });
    await expect(runDbOperation({
      db,
      operation: "createOrUpdateUser",
      payload: {
        uid: "user-6",
        data: {
          e2eePrivateKeyBackup: {
            version: 1,
            algorithm: "PBKDF2-AES-GCM",
            iterations: 310000,
            salt: Buffer.alloc(16, 1).toString("base64"),
            iv: Buffer.alloc(12, 2).toString("base64"),
            ciphertext: Buffer.alloc(32, 3).toString("base64"),
          },
        },
      },
      authUid: "user-6",
    })).rejects.toMatchObject({ code: "message_pin_owns_recovery", status: 409 });
  });

  it("rejects malformed PIN and base64 inputs without storing anything", async () => {
    const db = createMemoryFirestore();
    await expect(enrollMessagePin(db, "user-4", { ...validPayload, pin: "１２３４" })).rejects.toBeInstanceOf(MessagePinError);
    await expect(enrollMessagePin(db, "user-4", { ...validPayload, pin: "12345" })).rejects.toMatchObject({ code: "invalid_payload" });
    await expect(enrollMessagePin(db, "user-4", { ...validPayload, serverShare: "not-base64" })).rejects.toMatchObject({ code: "invalid_payload" });
    expect(await getMessagePinStatus(db, "user-4")).toEqual({ status: "none" });
  });
});
