import { createHmac } from "node:crypto";
import request from "supertest";
import type { Express } from "express";
import type { AuthEmailEvent } from "@aura/contracts";
import { openPayload } from "@aura/queue";
import {
  createStaffMember,
  type StaffServiceDeps,
} from "../src/modules/staff/staff-account.service.js";
import type { TestContext } from "./harness.js";

export const ADMIN_ORIGIN = "http://localhost:3001";
export const OUTBOX_KEY = "c".repeat(32);

function decodeBase32(input: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const cleaned = input.replace(/=+$/, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of cleaned) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function computeTotp(totpUri: string, offsetSteps = 0): string {
  const secret = new URL(totpUri).searchParams.get("secret");
  if (!secret) throw new Error(`Missing secret in URI: ${totpUri}`);
  const counter = Math.floor(Date.now() / 1000 / 30) + offsetSteps;
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac("sha1", decodeBase32(secret)).update(buf).digest();
  const offset = (hmac[hmac.length - 1] ?? 0) & 0x0f;
  const binary =
    (((hmac[offset] ?? 0) & 0x7f) << 24) |
    (((hmac[offset + 1] ?? 0) & 0xff) << 16) |
    (((hmac[offset + 2] ?? 0) & 0xff) << 8) |
    ((hmac[offset + 3] ?? 0) & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

export function cookiePair(setCookies: unknown): string {
  const list = Array.isArray(setCookies) ? (setCookies as string[]) : [];
  return list.map((c) => c.split(";")[0]).join("; ");
}

export async function createActiveAdmin(
  ctx: TestContext,
  deps: StaffServiceDeps,
  app: Express,
  options: { email: string; name?: string; password?: string; enrolMfa?: boolean },
): Promise<{ id: string; email: string; cookie: string; totpURI?: string }> {
  const password = options.password ?? "AdminStrongPassword1!";
  const { id } = await createStaffMember(deps, {
    email: options.email,
    name: options.name ?? "Admin",
    actorStaffId: null,
  });

  const inviteRow = await ctx.prisma.outboxEvent.findFirstOrThrow({
    where: { aggregateId: id, eventType: "staff.set-password" },
  });
  const invite = openPayload<AuthEmailEvent>(
    (inviteRow.payloadJson as { sealed: string }).sealed,
    OUTBOX_KEY,
    inviteRow.id,
  );
  if (invite.type !== "staff.set-password") throw new Error("unexpected invite type");
  const token = new URL(invite.url).searchParams.get("token")!;

  const resetRes = await request(app)
    .post("/api/v1/admin/auth/reset-password")
    .set("Origin", ADMIN_ORIGIN)
    .send({ newPassword: password, token });
  if (resetRes.status !== 200) throw new Error(`reset-password failed: ${resetRes.status}`);

  const loginRes = await request(app)
    .post("/api/v1/admin/auth/sign-in/email")
    .set("Origin", ADMIN_ORIGIN)
    .send({ email: options.email, password });
  if (loginRes.status !== 200) throw new Error(`sign-in failed: ${loginRes.status}`);
  const setupCookie = cookiePair(loginRes.headers["set-cookie"]);

  if (options.enrolMfa === false) {
    return { id, email: options.email, cookie: setupCookie };
  }

  const enableRes = await request(app)
    .post("/api/v1/admin/auth/two-factor/enable")
    .set("Origin", ADMIN_ORIGIN)
    .set("Cookie", setupCookie)
    .send({ password });
  if (enableRes.status !== 200) throw new Error(`enable 2fa failed: ${enableRes.status}`);
  const totpURI = enableRes.body.totpURI as string;

  const verifyRes = await request(app)
    .post("/api/v1/admin/auth/two-factor/verify-totp")
    .set("Origin", ADMIN_ORIGIN)
    .set("Cookie", setupCookie)
    .send({ code: computeTotp(totpURI, 0) });
  if (verifyRes.status !== 200) throw new Error(`verify 2fa failed: ${verifyRes.status}`);

  const mfaCookie = cookiePair(verifyRes.headers["set-cookie"]) || setupCookie;
  return { id, email: options.email, cookie: mfaCookie, totpURI };
}
