import { createHmac, hkdfSync } from "node:crypto";
import type { Prisma } from "@aura/db";
import { authEmailEventSchema, type AuthEmailEvent } from "@aura/contracts";
import { sealPayload } from "@aura/queue";
import { generateUuidV7 } from "@aura/utils";
import type { AuthDeps } from "./auth-deps.js";

const IP_HASH_SALT = Buffer.from("aura-elite-ip-hash-v1", "utf8");
const IP_HASH_INFO = Buffer.from("ip-hash", "utf8");

export function hashIp(ip: string, secret: string): string {
  const key = Buffer.from(hkdfSync("sha256", secret, IP_HASH_SALT, IP_HASH_INFO, 32));
  return createHmac("sha256", key).update(ip).digest("hex");
}

export async function enqueueAuthEmail(
  deps: AuthDeps,
  event: AuthEmailEvent,
  aggregateId: string,
  tx?: Prisma.TransactionClient,
): Promise<void> {
  const validated = authEmailEventSchema.parse(event);
  const id = generateUuidV7();
  const sealed = sealPayload(validated, deps.env.OUTBOX_ENCRYPTION_KEY, id);
  const aggregateType = validated.type.startsWith("staff.") ? "staff_user" : "user";
  const db = tx ?? deps.prisma;

  await db.outboxEvent.create({
    data: {
      id,
      aggregateType,
      aggregateId,
      eventType: validated.type,
      payloadJson: { sealed },
      status: "PENDING",
    },
  });
}

export function buildFrontendAuthUrl(baseUrl: string, path: string, token: string): string {
  const url = new URL(path, baseUrl);
  url.searchParams.set("token", token);
  return url.toString();
}
