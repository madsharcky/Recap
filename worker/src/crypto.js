// AES-256-GCM decryption for the tenant-carried Paystack secret key
// (issue #128). The Worker stores an encrypted copy of the tenant's Paystack
// secret key (base64 of IV || ciphertext || tag, random 12-byte IV per save)
// and decrypts it in-Worker at charge time — the plaintext never leaves the
// Worker, and never reaches any panel surface.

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
