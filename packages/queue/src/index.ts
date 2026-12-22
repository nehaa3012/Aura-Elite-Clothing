import { Queue, type JobsOptions } from "bullmq";
import { Redis } from "ioredis";

export type { Redis };
export { sealPayload, openPayload } from "./sealed-payload.js";

export const QUEUE_NAMES = {
  EMAIL: "email",
  NOTIFICATIONS: "notifications",
  INVENTORY_RESERVATION_EXPIRY: "inventory-reservation-expiry",
  PAYMENT_RECONCILIATION: "payment-reconciliation",
  SHIPMENT_CREATION: "shipment-creation",
  SHIPMENT_TRACKING: "shipment-tracking",
  REFUND_RECONCILIATION: "refund-reconciliation",
  IMAGE_PROCESSING: "image-processing",
  MEDIA_CLEANUP: "media-cleanup",
  CATALOG_IMPORT: "catalog-import",
  CART_ABANDONMENT: "cart-abandonment",
  ANALYTICS: "analytics",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export interface MediaValidationJobData {
  mediaAssetId: string;
  productId: string;
  role: string;
}

export interface MediaCleanupJobData {
  triggeredAt?: string;
}

export interface CatalogImportJobData {
  importJobId: string;
}

export interface MediaValidationQueue {
  add(name: string, data: MediaValidationJobData, opts?: JobsOptions): Promise<unknown>;
  close(): Promise<void>;
}

export function createMediaValidationQueue(connection: Redis): MediaValidationQueue {
  return new Queue<MediaValidationJobData>(QUEUE_NAMES.IMAGE_PROCESSING, {
    connection,
    defaultJobOptions: DEFAULT_JOB_OPTIONS,
  });
}

export interface CatalogImportQueue {
  add(name: string, data: CatalogImportJobData, opts?: JobsOptions): Promise<unknown>;
  close(): Promise<void>;
}

export function createCatalogImportQueue(connection: Redis): CatalogImportQueue {
  return new Queue<CatalogImportJobData>(QUEUE_NAMES.CATALOG_IMPORT, {
    connection,
    defaultJobOptions: DEFAULT_JOB_OPTIONS,
  });
}

export const DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: {
    type: "exponential",
    delay: 10_000,
  },
  removeOnComplete: {
    age: 24 * 3600,
    count: 1000,
  },
  removeOnFail: {
    age: 7 * 24 * 3600,
  },
};

/**
 * Creates a Redis connection configured for BullMQ workers (maxRetriesPerRequest: null).
 */
export function createWorkerRedisConnection(redisUrl: string): Redis {
  return new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    retryStrategy(times) {
      return Math.min(Math.max(times * 500, 1000), 20_000);
    },
  });
}

/**
 * Creates a standard Redis client for caching, rate limiting, and API readiness checks.
 */
export function createRedisClient(redisUrl: string): Redis {
  return new Redis(redisUrl, {
    maxRetriesPerRequest: 2,
    connectTimeout: 2000,
    commandTimeout: 2000,
    enableReadyCheck: true,
    lazyConnect: true,
  });
}
