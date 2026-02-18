function ensureBrowserCrypto() {
  if (typeof window === "undefined" || !window.crypto?.subtle) {
    throw new Error("WebCrypto is only available in the browser");
  }
  return window.crypto;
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

function bytesToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

const privateKeyStorageKey = (uid: string) => `ncsm_e2ee_private_${uid}`;
const publicKeyStorageKey = (uid: string) => `ncsm_e2ee_public_${uid}`;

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

export async function ensureLocalE2EEKeyPair(uid: string): Promise<{ publicKey: string }> {
  ensureBrowserCrypto();
  const existingPrivate = window.localStorage.getItem(privateKeyStorageKey(uid));
  const existingPublic = window.localStorage.getItem(publicKeyStorageKey(uid));
  if (existingPrivate && existingPublic) {
    return { publicKey: existingPublic };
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

  return { publicKey };
}

async function getLocalPrivateKey(uid: string): Promise<CryptoKey> {
  await ensureLocalE2EEKeyPair(uid);
  const raw = window.localStorage.getItem(privateKeyStorageKey(uid));
  if (!raw) throw new Error("Missing private key");
  return importPrivateJwk(JSON.parse(raw) as JsonWebKey);
}

export async function encryptForPeer(
  uid: string,
  peerPublicKeyBase64: string,
  plaintext: string
): Promise<{ ciphertext: string; iv: string; senderPublicKey: string }> {
  const crypto = ensureBrowserCrypto();
  const { publicKey } = await ensureLocalE2EEKeyPair(uid);
  const privateKey = await getLocalPrivateKey(uid);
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
    senderPublicKey: publicKey,
  };
}

export async function decryptFromPeer(
  uid: string,
  peerPublicKeyBase64: string,
  ciphertextBase64: string,
  ivBase64: string
): Promise<string> {
  const crypto = ensureBrowserCrypto();
  const privateKey = await getLocalPrivateKey(uid);
  const sharedKey = await deriveAesKey(privateKey, base64ToBytes(peerPublicKeyBase64));
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytesToArrayBuffer(base64ToBytes(ivBase64)) },
    sharedKey,
    bytesToArrayBuffer(base64ToBytes(ciphertextBase64))
  );
  return new TextDecoder().decode(decrypted);
}
