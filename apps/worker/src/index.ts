import { config as loadDotenv } from "dotenv";
import { Queue, Worker } from "bullmq";
import { loadWorkerEnv } from "@aura/config";
import { createPrismaClient, pingDatabase } from "@aura/db";
import { createLogger } from "@aura/logger";
import { QUEUE_NAMES, createWorkerRedisConnection } from "@aura/queue";
import { processEmailOutboxJob, type OutboxEmailJobData } from "./email/processor.js";
import { createEmailSender } from "./email/sender.js";
import { startOutboxRelay } from "./outbox/relay.js";

// Local development keeps a single .env at the repository root; real env vars take precedence.
loadDotenv({ path: new URL("../../../.env", import.meta.url) });

const env = loadWorkerEnv();
const logger = createLogger({
  service: "aura-worker",
  env: env.NODE_ENV,
  level: env.LOG_LEVEL,
});

const prisma = createPrismaClient(env.DATABASE_URL);
const connection = createWorkerRedisConnection(env.REDIS_URL);
const emailQueue = new Queue<OutboxEmailJobData>(QUEUE_NAMES.EMAIL, { connection });
const emailSender = createEmailSender(env);

const emailWorker = new Worker<OutboxEmailJobData>(
  QUEUE_NAMES.EMAIL,
  async (job) => {
    await processEmailOutboxJob(
      {
        prisma,
        logger,
        sender: emailSender,
        encryptionKey: env.OUTBOX_ENCRYPTION_KEY,
      },
      job.data,
    );
  },
  { connection, concurrency: 5 },
);

emailWorker.on("failed", (job, err) => {
  logger.error({ jobId: job?.id, err }, "Worker job failed");
});

const stopOutbox = startOutboxRelay({
  prisma,
  emailQueue,
  logger,
  pollIntervalMs: env.OUTBOX_POLL_INTERVAL_MS,
});

async function bootstrap(): Promise<void> {
  try {
    await pingDatabase(prisma);
    await connection.ping();
    logger.info("Aura Elite worker started and connected to PostgreSQL + Redis");
  } catch (err) {
    logger.error({ err }, "Worker startup connectivity check failed (will keep retrying)");
  }
}

void bootstrap();

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "Worker shutting down gracefully");
  stopOutbox();
  await Promise.allSettled([
    emailWorker.close(),
    emailQueue.close(),
    prisma.$disconnect(),
    connection.quit(),
  ]);
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
