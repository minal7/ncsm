import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  ensureLocalE2EEKeyPair,
  regenerateLocalE2EEKeyPair,
  encryptForPeer,
  decryptFromPeer,
  createEncryptedPrivateKeyBackup,
  restoreLocalE2EEKeyPairFromBackup,
  wrapLocalKeyWithSecret,
  restoreLocalKeyWithSecret,
  generateRecoveryCode,
  normalizeRecoveryCode,
} from "@/lib/e2ee";
import type { E2EEPasskeyBackup } from "@/types";

// e2ee.ts targets the browser (window.crypto + localStorage). Provide a minimal
// browser-like global backed by Node's WebCrypto and an in-memory store.
const store = new Map<string, string>();
const localStorageMock = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
};

beforeEach(() => {
  store.clear();
  vi.stubGlobal("window", {
    crypto: globalThis.crypto,
    localStorage: localStorageMock,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
});

function clearUser(uid: string) {
  store.delete(`ncsm_e2ee_private_${uid}`);
  store.delete(`ncsm_e2ee_public_${uid}`);
  store.delete(`ncsm_e2ee_keyring_${uid}`);
}

describe("ECDH messaging between two users", () => {
  it("lets each user decrypt the other's messages with correctly paired keys", async () => {
    const a = await ensureLocalE2EEKeyPair("A");
    const b = await ensureLocalE2EEKeyPair("B");
    expect(a?.publicKey).toBeTruthy();
    expect(b?.publicKey).toBeTruthy();

    const fromA = await encryptForPeer("A", b!.publicKey, "hi from A");
    const seenByB = await decryptFromPeer("B", a!.publicKey, fromA.ciphertext, fromA.iv, b!.publicKey);
    expect(seenByB).toBe("hi from A");

    const fromB = await encryptForPeer("B", a!.publicKey, "hi from B");
    const seenByA = await decryptFromPeer("A", b!.publicKey, fromB.ciphertext, fromB.iv, a!.publicKey);
    expect(seenByA).toBe("hi from B");
  });
});

describe("recovery-code backup", () => {
  it("restores the key on a fresh device so old messages decrypt", async () => {
    const a = await ensureLocalE2EEKeyPair("A");
    const b = await regenerateLocalE2EEKeyPair("B");

    const code = normalizeRecoveryCode(generateRecoveryCode());
    const { backup, publicKey } = await createEncryptedPrivateKeyBackup("B", code);
    expect(publicKey).toBe(b.publicKey);

    // A sends to B's published public key.
    const fromA = await encryptForPeer("A", b.publicKey, "secret");

    // B switches to a brand new device: local key material is gone.
    clearUser("B");

    const restored = await restoreLocalE2EEKeyPairFromBackup("B", backup, code);
    expect(restored.publicKey).toBe(b.publicKey);

    const decrypted = await decryptFromPeer("B", a!.publicKey, fromA.ciphertext, fromA.iv, b.publicKey);
    expect(decrypted).toBe("secret");
  });

  it("rejects the wrong recovery code", async () => {
    await regenerateLocalE2EEKeyPair("B");
    const code = normalizeRecoveryCode(generateRecoveryCode());
    const { backup } = await createEncryptedPrivateKeyBackup("B", code);
    clearUser("B");
    await expect(
      restoreLocalE2EEKeyPairFromBackup("B", backup, "WRONGCODEWRONGCODE")
    ).rejects.toThrow();
  });
});

describe("secret-wrapped (passkey) backup", () => {
  it("round-trips the key through a raw high-entropy secret", async () => {
    const c = await regenerateLocalE2EEKeyPair("C");
    const secret = globalThis.crypto.getRandomValues(new Uint8Array(32));
    const { iv, ciphertext } = await wrapLocalKeyWithSecret("C", secret);

    const backup: E2EEPasskeyBackup = {
      version: 1,
      algorithm: "AES-GCM",
      credentialId: "cred",
      prfSalt: "salt",
      iv,
      ciphertext,
    };

    clearUser("C");
    const restored = await restoreLocalKeyWithSecret("C", backup, secret);
    expect(restored.publicKey).toBe(c.publicKey);
  });

  it("fails with the wrong secret", async () => {
    await regenerateLocalE2EEKeyPair("C");
    const secret = globalThis.crypto.getRandomValues(new Uint8Array(32));
    const { iv, ciphertext } = await wrapLocalKeyWithSecret("C", secret);
    const backup: E2EEPasskeyBackup = {
      version: 1,
      algorithm: "AES-GCM",
      credentialId: "cred",
      prfSalt: "salt",
      iv,
      ciphertext,
    };
    clearUser("C");
    const wrong = globalThis.crypto.getRandomValues(new Uint8Array(32));
    await expect(restoreLocalKeyWithSecret("C", backup, wrong)).rejects.toThrow();
  });
});

describe("generateRecoveryCode", () => {
  it("produces a grouped, high-entropy code", () => {
    const code = generateRecoveryCode();
    expect(code).toMatch(/^[0-9A-HJ-NP-TV-Z]{5}(-[0-9A-HJ-NP-TV-Z]{5}){3}$/);
    expect(normalizeRecoveryCode(code)).toHaveLength(20);
  });
});
