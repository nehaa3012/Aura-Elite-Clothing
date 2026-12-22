import { config as loadDotenv } from "dotenv";
import { loadApiEnv } from "@aura/config";
import { createPrismaClient } from "@aura/db";
import { createLogger } from "@aura/logger";
import { createRedisClient } from "@aura/queue";
import { resetStaffMfa } from "../modules/staff/staff-account.service.js";

loadDotenv({ path: new URL("../../../../.env", import.meta.url) });

function readFlag(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

async function main(): Promise<void> {
  const rawEmail = readFlag("email");
  if (!rawEmail) {
    console.error("Usage: pnpm admin:reset-mfa --email <email>");
    process.exit(1);
  }
  const email = rawEmail.trim().toLowerCase();

  const env = loadApiEnv();
  const logger = createLogger({ service: "aura-cli", env: env.NODE_ENV, level: "warn" });
  const prisma = createPrismaClient(env.DATABASE_URL);
  const redis = createRedisClient(env.REDIS_URL);

  try {
    const staff = await prisma.staffUser.findUnique({ where: { email }, select: { id: true } });
    if (!staff) {
      console.error("No admin account found for that email.");
      process.exitCode = 1;
      return;
    }

    await resetStaffMfa({ env, prisma, redis, logger }, { staffId: staff.id, actorStaffId: null });
    console.log(
      `MFA reset for ${email}. All sessions revoked and notification queued in outbox_events.`,
    );
  } finally {
    await Promise.allSettled([prisma.$disconnect(), redis.quit()]);
  }
}

void main();
