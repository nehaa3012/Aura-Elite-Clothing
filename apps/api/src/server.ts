import { config as loadDotenv } from "dotenv";
import { loadApiEnv } from "@aura/config";
import { createPrismaClient, pingDatabase } from "@aura/db";
import { createLogger } from "@aura/logger";
import {
  createCatalogImportQueue,
  createMediaValidationQueue,
  createRedisClient,
} from "@aura/queue";
import { createS3StorageAdapter } from "@aura/storage";
import { createApp } from "./app.js";
import { createCustomerAuth } from "./modules/auth/customer-auth.js";
import { createStaffAuth } from "./modules/auth/staff-auth.js";

// Local development keeps a single .env at the repository root; real env vars take precedence.
loadDotenv({ path: new URL("../../../.env", import.meta.url) });

const env = loadApiEnv();
const logger = createLogger({
  service: "aura-api",
  env: env.NODE_ENV,
  level: env.LOG_LEVEL,
});

const prisma = createPrismaClient(env.DATABASE_URL);
const redis = createRedisClient(env.REDIS_URL);
const storage = createS3StorageAdapter(env);
const mediaQueue = createMediaValidationQueue(redis);
const catalogImportQueue = createCatalogImportQueue(redis);
const customerAuth = createCustomerAuth({ env, prisma, redis, logger });
const staffAuth = createStaffAuth({ env, prisma, redis, logger });

const app = createApp({
  env,
  logger,
  customerAuth,
  staffAuth,
  adminDeps: { env, prisma, redis, logger, staffAuth, storage, mediaQueue, catalogImportQueue },
  catalogDeps: { prisma, redis, logger },
  healthChecks: {
    pingDatabase: async () => {
      await pingDatabase(prisma);
    },
    pingRedis: async () => {
      if (redis.status === "wait") {
        await redis.connect();
      }
      await redis.ping();
    },
  },
});

const server = app.listen(env.API_PORT, (err) => {
  if (err) {
    logger.fatal({ err, port: env.API_PORT }, "API server failed to start");
    process.exit(1);
  }
  logger.info({ port: env.API_PORT }, "Aura Elite API server listening");
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "Graceful shutdown initiated");
  server.close(async () => {
    try {
      await Promise.allSettled([
        mediaQueue.close(),
        catalogImportQueue.close(),
        prisma.$disconnect(),
        redis.quit(),
      ]);
      logger.info("Shutdown completed cleanly");
      process.exit(0);
    } catch (err) {
      logger.error({ err }, "Error during shutdown");
      process.exit(1);
    }
  });

  setTimeout(() => {
    logger.error("Forced exit after shutdown timeout");
    process.exit(1);
  }, 10_000).unref();
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
