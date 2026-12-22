import { createHmac } from "node:crypto";
import type { Redis } from "@aura/queue";

const TOTP_TTL_SECONDS = 90;

/**
 * Atomically claims a TOTP code for a staff member for 90 seconds in Redis.
 * Uses an HMAC of the code so raw TOTP values are never stored in Redis.
 * Returns true if claimed (first use), false if already used (replay).
 */
export async function claimTotpCode(
  redis: Redis,
  staffId: string,
  code: string,
  hmacKey = "aura-totp-replay-guard",
): Promise<boolean> {
  const mac = createHmac("sha256", hmacKey).update(`${staffId}:${code.trim()}`).digest("base64url");
  const key = `totp:used:${staffId}:${mac}`;
  const result = await redis.set(key, "1", "EX", TOTP_TTL_SECONDS, "NX");
  return result === "OK";
}
