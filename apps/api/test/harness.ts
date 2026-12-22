import { createPrismaClient, type PrismaClient } from "@aura/db";
import { truncateAll } from "@aura/db/testing";
import { createRedisClient, type Redis } from "@aura/queue";

export interface TestContext {
  prisma: PrismaClient;
  redis: Redis;
  testDbUrl: string;
  testRedisUrl: string;
  reset(): Promise<void>;
  close(): Promise<void>;
}

export async function createTestContext(): Promise<TestContext> {
  const testDbUrl = process.env["TEST_DATABASE_URL"];
  const testRedisUrl = process.env["TEST_REDIS_URL"];
  if (!testDbUrl || !testRedisUrl) {
    throw new Error("TEST_DATABASE_URL / TEST_REDIS_URL missing; globalSetup did not run");
  }

  const prisma = createPrismaClient(testDbUrl);
  const redis = createRedisClient(testRedisUrl);
  if (redis.status === "wait") {
    await redis.connect();
  }

  return {
    prisma,
    redis,
    testDbUrl,
    testRedisUrl,
    async reset() {
      await truncateAll(prisma);
      await redis.flushdb();
    },
    async close() {
      await Promise.allSettled([prisma.$disconnect(), redis.quit()]);
    },
  };
}
