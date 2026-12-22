import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const VERSION_PREFIX = "v1:";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const HKDF_SALT = Buffer.from("aura-elite-outbox-v1", "utf8");
const HKDF_INFO = Buffer.from("outbox-payload", "utf8");

function deriveKey(masterKey: string): Buffer {
  return Buffer.from(hkdfSync("sha256", masterKey, HKDF_SALT, HKDF_INFO, KEY_BYTES));
}

/**
 * Encrypts an outbox payload with AES-256-GCM using a key derived via HKDF-SHA256
 * and binds the ciphertext to the row's `eventId` via AAD.
 */
export function sealPayload(data: unknown, key: string, eventId: string): string {
  const derivedKey = deriveKey(key);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", derivedKey, iv);
  cipher.setAAD(Buffer.from(eventId, "utf8"));

  const plaintext = Buffer.from(JSON.stringify(data), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${VERSION_PREFIX}${Buffer.concat([iv, tag, ciphertext]).toString("base64url")}`;
}

/**
 * Decrypts and authenticates an outbox payload produced by `sealPayload`.
 * Throws if tampered, wrong version, wrong key, or bound to a different `eventId`.
 */
export function openPayload<T>(sealed: string, key: string, eventId: string): T {
  if (!sealed.startsWith(VERSION_PREFIX)) {
    throw new Error("Unsupported sealed payload version");
  }

  const encoded = sealed.slice(VERSION_PREFIX.length);
  const raw = Buffer.from(encoded, "base64url");
  if (raw.length <= IV_BYTES + TAG_BYTES) {
    throw new Error("Malformed sealed payload");
  }

  const iv = raw.subarray(0, IV_BYTES);
  const tag = raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ciphertext = raw.subarray(IV_BYTES + TAG_BYTES);

  const derivedKey = deriveKey(key);
  const decipher = createDecipheriv("aes-256-gcm", derivedKey, iv);
  decipher.setAAD(Buffer.from(eventId, "utf8"));
  decipher.setAuthTag(tag);

  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  return JSON.parse(plaintext) as T;
}
