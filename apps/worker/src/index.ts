import { config as loadDotenv } from "dotenv";
import { Queue, Worker } from "bullmq";
import { loadWorkerEnv } from "@aura/config";
import { createPrismaClient, pingDatabase } from "@aura/db";
import { createLogger } from "@aura/logger";
import {
  QUEUE_NAMES,
  createWorkerRedisConnection,
  type CatalogImportJobData,
  type MediaCleanupJobData,
  type MediaValidationJobData,
} from "@aura/queue";
import { createS3StorageAdapter } from "@aura/storage";
import { processCatalogImportJob } from "./catalog/import-processor.js";
import { processEmailOutboxJob, type OutboxEmailJobData } from "./email/processor.js";
import { createEmailSender } from "./email/sender.js";
import { cleanupStalePendingMedia } from "./media/cleanup.js";
import { processMediaValidationJob } from "./media/processor.js";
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
const storage = createS3StorageAdapter(env);
const emailQueue = new Queue<OutboxEmailJobData>(QUEUE_NAMES.EMAIL, { connection });
const mediaCleanupQueue = new Queue<MediaCleanupJobData>(QUEUE_NAMES.MEDIA_CLEANUP, { connection });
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
  logger.error({ jobId: job?.id, err }, "Email worker job failed");
});

const mediaWorker = new Worker<MediaValidationJobData>(
  QUEUE_NAMES.IMAGE_PROCESSING,
  async (job) => {
    const isFinalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    await processMediaValidationJob(
      {
        prisma,
        storage,
        redis: connection,
        logger,
        publicBucket: env.S3_BUCKET,
        privateBucket: env.S3_PRIVATE_BUCKET,
      },
      job.data,
      { isFinalAttempt },
    );
  },
  { connection, concurrency: 2 },
);

mediaWorker.on("failed", (job, err) => {
  logger.error({ jobId: job?.id, err }, "Media validation worker job failed");
});

const mediaCleanupWorker = new Worker<MediaCleanupJobData>(
  QUEUE_NAMES.MEDIA_CLEANUP,
  async () => {
    const summary = await cleanupStalePendingMedia({
      prisma,
      storage,
      logger,
      privateBucket: env.S3_PRIVATE_BUCKET,
    });
    logger.info(summary, "Stale pending media cleanup finished");
  },
  { connection, concurrency: 1 },
);

mediaCleanupWorker.on("failed", (job, err) => {
  logger.error({ jobId: job?.id, err }, "Media cleanup worker job failed");
});

const catalogImportWorker = new Worker<CatalogImportJobData>(
  QUEUE_NAMES.CATALOG_IMPORT,
  async (job) => {
    const isFinalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    await processCatalogImportJob(
      {
        prisma,
        storage,
        redis: connection,
        logger,
        privateBucket: env.S3_PRIVATE_BUCKET,
      },
      job.data,
      { isFinalAttempt },
    );
  },
  { connection, concurrency: 1 },
);

catalogImportWorker.on("failed", (job, err) => {
  logger.error({ jobId: job?.id, err }, "Catalog import worker job failed");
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
    await mediaCleanupQueue.upsertJobScheduler(
      "media-cleanup-hourly",
      { every: 60 * 60 * 1000 },
      { name: "cleanup-stale-pending-media", data: {} },
    );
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
    mediaWorker.close(),
    mediaCleanupWorker.close(),
    catalogImportWorker.close(),
    emailQueue.close(),
    mediaCleanupQueue.close(),
    prisma.$disconnect(),
    connection.quit(),
  ]);
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
