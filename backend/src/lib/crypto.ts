// AES-GCM encrypt/decrypt helpers for storing Google refresh tokens at rest in D1.
// TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key, e.g. generated with:
//   openssl rand -base64 32

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

async function getKey(secretB64: string): Promise<CryptoKey> {
  const raw = b64ToBytes(secretB64);
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptSecret(plaintext: string, keyB64: string): Promise<string> {
  const key = await getKey(keyB64);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
  const cipherBytes = new Uint8Array(cipherBuf);
  // store as iv.ciphertext, both base64
  return `${bytesToB64(iv)}.${bytesToB64(cipherBytes)}`;
}

export async function decryptSecret(stored: string, keyB64: string): Promise<string> {
  const [ivB64, dataB64] = stored.split(".");
  if (!ivB64 || !dataB64) throw new Error("Invalid encrypted payload format");
  const key = await getKey(keyB64);
  const iv = b64ToBytes(ivB64);
  const data = b64ToBytes(dataB64);
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
  return new TextDecoder().decode(plainBuf);
}

export function randomApiKey(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const b64 = bytesToB64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${prefix}_${b64}`;
}

export async function hmacSign(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return bytesToB64(new Uint8Array(sigBuf));
}
