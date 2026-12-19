import "dotenv/config";
import { loadApiEnv } from "@aura/config";
import { createPrismaClient, pingDatabase } from "@aura/db";
import { createLogger } from "@aura/logger";
import { createRedisClient } from "@aura/queue";
import { createApp } from "./app.js";

const env = loadApiEnv();
const logger = createLogger({
  service: "aura-api",
  env: env.NODE_ENV,
  level: env.LOG_LEVEL,
});

const prisma = createPrismaClient(env.DATABASE_URL);
const redis = createRedisClient(env.REDIS_URL);

const app = createApp({
  env,
  logger,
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

const server = app.listen(env.API_PORT, () => {
  logger.info({ port: env.API_PORT }, "Aura Elite API server listening");
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "Graceful shutdown initiated");
  server.close(async () => {
    try {
      await Promise.allSettled([prisma.$disconnect(), redis.quit()]);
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
