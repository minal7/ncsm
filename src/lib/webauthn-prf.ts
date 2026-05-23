// WebAuthn passkey + PRF extension.
//
// We use a passkey purely as a key-wrapping device: evaluating the PRF
// extension with a fixed salt yields a stable, high-entropy secret that is
// gated behind the device biometric/PIN. That secret wraps the E2EE private
// key and never leaves the device. We do NOT use the passkey for server-side
// authentication, so a locally generated challenge is sufficient.

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toUint8(buffer: ArrayBuffer | undefined | null): Uint8Array | null {
  if (!buffer) return null;
  return new Uint8Array(buffer);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

function getRpId(): string {
  // rpId must be a registrable suffix of the origin; the hostname works for
  // both localhost and the deployed domain.
  return window.location.hostname;
}

export type PasskeyRegistration = {
  credentialId: string;
  prfSalt: string;
  secret: Uint8Array;
};

/** Cheap pre-check; true PRF support can only be confirmed during registration. */
export async function isPasskeySupported(): Promise<boolean> {
  if (typeof window === "undefined" || !window.PublicKeyCredential) return false;
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

function extractPrfFirst(cred: PublicKeyCredential): Uint8Array | null {
  const ext = cred.getClientExtensionResults() as {
    prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } };
  };
  return toUint8(ext.prf?.results?.first);
}

function prfEnabled(cred: PublicKeyCredential): boolean {
  const ext = cred.getClientExtensionResults() as { prf?: { enabled?: boolean } };
  return Boolean(ext.prf?.enabled);
}

/**
 * Register a passkey with PRF and derive the wrapping secret.
 * Returns null if the authenticator does not support the PRF extension, so the
 * caller can fall back to the recovery code.
 */
export async function registerPasskeyWithPrf(params: {
  uid: string;
  userName: string;
  displayName: string;
}): Promise<PasskeyRegistration | null> {
  if (typeof window === "undefined" || !window.PublicKeyCredential) return null;

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const prfSalt = crypto.getRandomValues(new Uint8Array(32));
  const userId = new TextEncoder().encode(params.uid);

  let cred: PublicKeyCredential | null = null;
  try {
    cred = (await navigator.credentials.create({
      publicKey: {
        challenge: toArrayBuffer(challenge),
        rp: { id: getRpId(), name: "NCSM" },
        user: { id: toArrayBuffer(userId), name: params.userName, displayName: params.displayName },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
        timeout: 60_000,
        extensions: { prf: { eval: { first: toArrayBuffer(prfSalt) } } } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
  } catch {
    return null;
  }
  if (!cred || !prfEnabled(cred)) return null;

  const credentialId = bytesToBase64Url(new Uint8Array(cred.rawId));

  // Some platforms return the PRF result at creation; others require a get().
  let secret = extractPrfFirst(cred);
  if (!secret) {
    secret = await evaluatePasskeyPrf({
      credentialId,
      prfSalt: bytesToBase64Url(prfSalt),
    }).catch(() => null);
  }
  if (!secret) return null;

  return { credentialId, prfSalt: bytesToBase64Url(prfSalt), secret };
}

/** Re-derive the wrapping secret from an existing passkey (unlock on a device). */
export async function evaluatePasskeyPrf(params: {
  credentialId: string;
  prfSalt: string;
}): Promise<Uint8Array> {
  if (typeof window === "undefined" || !window.PublicKeyCredential) {
    throw new Error("Passkeys are not available in this browser.");
  }
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: toArrayBuffer(challenge),
      rpId: getRpId(),
      allowCredentials: [
        { type: "public-key", id: toArrayBuffer(base64UrlToBytes(params.credentialId)) },
      ],
      userVerification: "required",
      timeout: 60_000,
      extensions: {
        prf: { eval: { first: toArrayBuffer(base64UrlToBytes(params.prfSalt)) } },
      } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;

  if (!assertion) {
    throw new Error("Passkey unlock was cancelled.");
  }
  const secret = extractPrfFirst(assertion);
  if (!secret) {
    throw new Error("This device could not unlock your keys with the passkey.");
  }
  return secret;
}
