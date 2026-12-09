// AES-256-GCM encryption/decryption for the tenant-carried Paystack secret key
// (issue #128). The Worker stores an encrypted copy of the tenant's Paystack
// secret key (base64 of IV || ciphertext || tag, random 12-byte IV per save)
// and decrypts it in-Worker at charge time — the plaintext never leaves the
// Worker, and never reaches any panel surface.
// The panel's settings endpoint (issue #129) is the only writer: it encrypts
// the tenant's key in-Worker before storing.

function base64ToBytes(input) {
  const bin = atob(String(input).trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export class PaystackKeyError extends Error {
  constructor(message) {
    super(message);
    this.name = "PaystackKeyError";
  }
}

// Decrypts the stored value with the master key. Throws PaystackKeyError on
// any failure — missing master key, missing value, malformed payload, or a
// decryption failure — so the caller can fail the charge visibly instead of
// silently falling back to another credential.
export async function decryptPaystackKey(masterKeyBase64, stored) {
  if (!masterKeyBase64) throw new PaystackKeyError("master key unavailable");
  if (!stored || typeof stored !== "string") throw new PaystackKeyError("tenant key missing");
  let keyBytes, raw;
  try {
    keyBytes = base64ToBytes(masterKeyBase64);
  } catch {
    throw new PaystackKeyError("master key malformed");
  }
  if (keyBytes.length !== 32) throw new PaystackKeyError("master key must be 32 bytes");
  try {
    raw = base64ToBytes(stored);
  } catch {
    throw new PaystackKeyError("stored key malformed");
  }
  if (raw.length < 12 + 16) throw new PaystackKeyError("stored key malformed");
  const iv = raw.slice(0, 12);
  const ciphertext = raw.slice(12);
  try {
    const key = await crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["decrypt"]);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    return new TextDecoder().decode(plain);
  } catch {
    throw new PaystackKeyError("stored key undecryptable");
  }
}

function bytesToBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

// Encrypts the plaintext key with the master key — base64 of IV || ciphertext || tag,
// random 12-byte IV per save. The inverse of decryptPaystackKey. Throws
// PaystackKeyError on any failure (master key missing/malformed/wrong length,
// missing plaintext, encryption failure) so callers fail visibly instead of
// persisting a bad value.
export async function encryptPaystackKey(masterKeyBase64, plaintext) {
  if (!masterKeyBase64) throw new PaystackKeyError("master key unavailable");
  if (!plaintext || typeof plaintext !== "string") throw new PaystackKeyError("key missing");
  let keyBytes;
  try {
    keyBytes = base64ToBytes(masterKeyBase64);
  } catch {
    throw new PaystackKeyError("master key malformed");
  }
  if (keyBytes.length !== 32) throw new PaystackKeyError("master key must be 32 bytes");
  try {
    const key = await crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["encrypt"]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plain = new TextEncoder().encode(plaintext);
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain);
    const raw = new Uint8Array(12 + ct.byteLength);
    raw.set(iv, 0);
    raw.set(new Uint8Array(ct), 12);
    return bytesToBase64(raw);
  } catch {
    throw new PaystackKeyError("encryption failed");
  }
}
