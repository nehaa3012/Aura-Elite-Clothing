import { Queue, Worker } from "bullmq";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AuthEmailEvent } from "@aura/contracts";
import { createPrismaClient, type PrismaClient } from "@aura/db";
import { truncateAll } from "@aura/db/testing";
import type { EmailMessage } from "@aura/email-templates";
import { createLogger } from "@aura/logger";
import { QUEUE_NAMES, createWorkerRedisConnection, sealPayload, type Redis } from "@aura/queue";
import { generateUuidV7 } from "@aura/utils";
import { processEmailOutboxJob, type OutboxEmailJobData } from "../src/email/processor.js";
import type { EmailSender } from "../src/email/sender.js";
import { relayOutboxOnce } from "../src/outbox/relay.js";

const KEY = "e".repeat(32);
const silentLogger = createLogger({ service: "worker-test", env: "test", level: "silent" });

async function insertEmailEvent(
  prisma: PrismaClient,
  event: AuthEmailEvent,
  overrides?: { status?: "PENDING" | "PROCESSING"; attempts?: number; lockedAt?: Date },
): Promise<string> {
  const id = generateUuidV7();
  await prisma.outboxEvent.create({
    data: {
      id,
      aggregateType: "user",
      aggregateId: generateUuidV7(),
      eventType: event.type,
      payloadJson: { sealed: sealPayload(event, KEY, id) },
      status: overrides?.status ?? "PENDING",
      attempts: overrides?.attempts ?? 0,
      lockedAt: overrides?.lockedAt ?? null,
    },
  });
  return id;
}

describe("outbox relay and email processor", () => {
  let prisma: PrismaClient;
  let redis: Redis;
  let queue: Queue<OutboxEmailJobData>;

  beforeAll(async () => {
    const testDbUrl = process.env["TEST_DATABASE_URL"];
    const testRedisUrl = process.env["TEST_REDIS_URL"];
    if (!testDbUrl || !testRedisUrl) {
      throw new Error("Worker test DB/Redis env missing");
    }
    prisma = createPrismaClient(testDbUrl);
    redis = createWorkerRedisConnection(testRedisUrl);
    await redis.ping();
    queue = new Queue<OutboxEmailJobData>(QUEUE_NAMES.EMAIL, { connection: redis });
  });

  beforeEach(async () => {
    await truncateAll(prisma);
    await redis.flushdb();
  });

  afterAll(async () => {
    await Promise.allSettled([queue.close(), prisma.$disconnect(), redis.quit()]);
  });

  it("relays and sends a PENDING email once, clears payloadJson, and puts only { eventId, attempt } in BullMQ", async () => {
    const sent: Array<{ to: string; message: EmailMessage; eventId: string }> = [];
    const sender: EmailSender = {
      async send(to, message, eventId) {
        sent.push({ to, message, eventId });
      },
    };

    const eventId = await insertEmailEvent(prisma, {
      type: "customer.verify-email",
      to: "asha@example.com",
      name: "Asha",
      url: "https://auraelite.in/verify-email?token=secret-123",
    });

    const count = await relayOutboxOnce({ prisma, emailQueue: queue, logger: silentLogger });
    expect(count).toBe(1);

    const jobs = await queue.getWaiting();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.data).toEqual({ eventId, attempt: 0 });

    const worker = new Worker<OutboxEmailJobData>(
      QUEUE_NAMES.EMAIL,
      async (job) => {
        await processEmailOutboxJob(
          { prisma, logger: silentLogger, sender, encryptionKey: KEY },
          job.data,
        );
      },
      { connection: redis, concurrency: 1 },
    );

    try {
      await viWaitUntil(async () => {
        const row = await prisma.outboxEvent.findUnique({ where: { id: eventId } });
        return row?.status === "PUBLISHED";
      });
    } finally {
      await worker.close();
    }

    const row = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(row.status).toBe("PUBLISHED");
    expect(row.payloadJson).toEqual({});
    expect(row.attempts).toBe(0);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe("asha@example.com");
  });

  it("two concurrent relays enqueue exactly one job", async () => {
    const eventId = await insertEmailEvent(prisma, {
      type: "customer.signup-attempt",
      to: "asha@example.com",
      name: "Asha",
    });

    const [a, b] = await Promise.all([
      relayOutboxOnce({ prisma, emailQueue: queue, logger: silentLogger }),
      relayOutboxOnce({ prisma, emailQueue: queue, logger: silentLogger }),
    ]);

    expect(a + b).toBe(1);
    const jobs = await queue.getWaiting();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.data.eventId).toBe(eventId);
  });

  it("retries twice then delivers once with attempts = 2", async () => {
    let calls = 0;
    const sender: EmailSender = {
      async send() {
        calls += 1;
        if (calls < 3) {
          throw new Error("Temporary SMTP timeout");
        }
      },
    };

    const eventId = await insertEmailEvent(prisma, {
      type: "customer.reset-password",
      to: "asha@example.com",
      name: "Asha",
      url: "https://auraelite.in/reset-password?token=retry-me",
    });

    // Attempt 0 fails
    await relayOutboxOnce({ prisma, emailQueue: queue, logger: silentLogger });
    await processEmailOutboxJob(
      { prisma, logger: silentLogger, sender, encryptionKey: KEY },
      { eventId, attempt: 0 },
    );
    let row = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(row.status).toBe("PENDING");
    expect(row.attempts).toBe(1);

    // Make due again and attempt 1 fails
    await prisma.outboxEvent.update({
      where: { id: eventId },
      data: { nextAttemptAt: new Date(Date.now() - 1000) },
    });
    await relayOutboxOnce({ prisma, emailQueue: queue, logger: silentLogger });
    await processEmailOutboxJob(
      { prisma, logger: silentLogger, sender, encryptionKey: KEY },
      { eventId, attempt: 1 },
    );
    row = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(row.status).toBe("PENDING");
    expect(row.attempts).toBe(2);

    // Make due again and attempt 2 succeeds
    await prisma.outboxEvent.update({
      where: { id: eventId },
      data: { nextAttemptAt: new Date(Date.now() - 1000) },
    });
    await relayOutboxOnce({ prisma, emailQueue: queue, logger: silentLogger });
    await processEmailOutboxJob(
      { prisma, logger: silentLogger, sender, encryptionKey: KEY },
      { eventId, attempt: 2 },
    );
    row = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(row.status).toBe("PUBLISHED");
    expect(row.attempts).toBe(2);
    expect(row.payloadJson).toEqual({});
    expect(calls).toBe(3);
  });

  it("marks FAILED and clears payload after 5 failures without leaking recipient/URL in lastError", async () => {
    const secretUrl = "https://auraelite.in/reset-password?token=top-secret-url";
    const recipient = "secret.user@example.com";
    const sender: EmailSender = {
      async send() {
        throw new Error(`Rejected ${recipient} for ${secretUrl}`);
      },
    };

    const eventId = await insertEmailEvent(prisma, {
      type: "customer.reset-password",
      to: recipient,
      name: "Asha",
      url: secretUrl,
    });

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await prisma.outboxEvent.update({
        where: { id: eventId },
        data: { status: "PROCESSING", attempts: attempt, lockedAt: new Date() },
      });
      await processEmailOutboxJob(
        { prisma, logger: silentLogger, sender, encryptionKey: KEY },
        { eventId, attempt },
      );
    }

    const row = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(row.status).toBe("FAILED");
    expect(row.attempts).toBe(5);
    expect(row.payloadJson).toEqual({});
    expect(row.lastError).not.toContain(recipient);
    expect(row.lastError).not.toContain(secretUrl);
  });

  it("reclaims an abandoned PROCESSING row (>5 min) and ignores its stale job", async () => {
    const sent: string[] = [];
    const sender: EmailSender = {
      async send(_to, _msg, id) {
        sent.push(id);
      },
    };

    const sixMinAgo = new Date(Date.now() - 6 * 60_000);
    const eventId = await insertEmailEvent(
      prisma,
      {
        type: "staff.mfa-reset",
        to: "admin@example.com",
        name: "Admin",
      },
      { status: "PROCESSING", attempts: 0, lockedAt: sixMinAgo },
    );

    const relayed = await relayOutboxOnce({ prisma, emailQueue: queue, logger: silentLogger });
    expect(relayed).toBe(1);

    // Old job wakes up with stale attempt 0 — must be ignored
    await processEmailOutboxJob(
      { prisma, logger: silentLogger, sender, encryptionKey: KEY },
      { eventId, attempt: 0 },
    );
    expect(sent).toHaveLength(0);

    // New job with reclaimed attempt 1 delivers
    await processEmailOutboxJob(
      { prisma, logger: silentLogger, sender, encryptionKey: KEY },
      { eventId, attempt: 1 },
    );
    expect(sent).toEqual([eventId]);

    const row = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(row.status).toBe("PUBLISHED");
    expect(row.attempts).toBe(1);
    expect(row.payloadJson).toEqual({});
  });

  it("fails immediately without leaking decrypted fields on invalid email payload schema", async () => {
    const secretUrl = "javascript:alert('xss')";
    const eventId = generateUuidV7();
    await prisma.outboxEvent.create({
      data: {
        id: eventId,
        aggregateType: "staff_user",
        aggregateId: generateUuidV7(),
        eventType: "staff.reset-password",
        payloadJson: {
          sealed: sealPayload(
            {
              type: "staff.reset-password",
              to: "admin@example.com",
              name: "Admin",
              url: secretUrl,
            },
            KEY,
            eventId,
          ),
        },
        status: "PROCESSING",
        attempts: 0,
        lockedAt: new Date(),
      },
    });

    let called = false;
    const sender: EmailSender = {
      async send() {
        called = true;
      },
    };

    await processEmailOutboxJob(
      { prisma, logger: silentLogger, sender, encryptionKey: KEY },
      { eventId, attempt: 0 },
    );

    const row = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(called).toBe(false);
    expect(row.status).toBe("FAILED");
    expect(row.payloadJson).toEqual({});
    expect(row.lastError).toBe("Invalid outbox email payload schema");
    expect(row.lastError).not.toContain(secretUrl);
    expect(row.lastError).not.toContain("admin@example.com");
  });

  it("relays and sends staff.reset-password events", async () => {
    const sent: Array<{ to: string; message: EmailMessage }> = [];
    const sender: EmailSender = {
      async send(to, message) {
        sent.push({ to, message });
      },
    };

    const eventId = await insertEmailEvent(prisma, {
      type: "staff.reset-password",
      to: "admin@auraelite.in",
      name: "Store Admin",
      url: "https://admin.auraelite.in/reset-password?token=staff-tok",
    });

    const relayed = await relayOutboxOnce({ prisma, emailQueue: queue, logger: silentLogger });
    expect(relayed).toBe(1);

    await processEmailOutboxJob(
      { prisma, logger: silentLogger, sender, encryptionKey: KEY },
      { eventId, attempt: 0 },
    );

    expect(sent).toHaveLength(1);
    expect(sent[0]?.message.subject).toContain("admin password");
    const row = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(row.status).toBe("PUBLISHED");
  });
});

async function viWaitUntil(predicate: () => Promise<boolean>, timeoutMs = 5000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error("Timed out waiting for condition");
}
