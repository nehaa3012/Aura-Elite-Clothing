import { config as loadDotenv } from "dotenv";
import { loadApiEnv } from "@aura/config";
import { createStaffBodySchema } from "@aura/contracts";
import { createPrismaClient } from "@aura/db";
import { createLogger } from "@aura/logger";
import { createRedisClient } from "@aura/queue";
import { createStaffAuth } from "../modules/auth/staff-auth.js";
import { bootstrapFirstAdmin } from "../modules/staff/staff-account.service.js";

loadDotenv({ path: new URL("../../../../.env", import.meta.url) });

function readFlag(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

async function main(): Promise<void> {
  const email = readFlag("email");
  const name = readFlag("name");
  const replacePending = process.argv.includes("--replace-pending");
  if (!email || !name) {
    console.error("Usage: pnpm admin:create --email <email> --name <name> [--replace-pending]");
    process.exit(1);
  }

  const parsed = createStaffBodySchema.safeParse({
    email: email.trim().toLowerCase(),
    name,
  });
  if (!parsed.success) {
    console.error("Invalid --email or --name. Provide a valid email and a 1–120 character name.");
    process.exit(1);
  }

  const env = loadApiEnv();
  const logger = createLogger({ service: "aura-cli", env: env.NODE_ENV, level: "warn" });
  const prisma = createPrismaClient(env.DATABASE_URL);
  const redis = createRedisClient(env.REDIS_URL);

  try {
    const staffAuth = createStaffAuth({ env, prisma, redis, logger });
    const created = await bootstrapFirstAdmin(
      { env, prisma, redis, logger, staffAuth },
      { email: parsed.data.email, name: parsed.data.name, replacePending },
    );

    console.log(
      `Admin account created (${created.id}). A 24-hour set-password email has been queued in outbox_events.`,
    );
  } catch (err) {
    console.error(err instanceof Error ? err.message : "Failed to create admin account.");
    process.exitCode = 1;
  } finally {
    await Promise.allSettled([prisma.$disconnect(), redis.quit()]);
  }
}

void main();
