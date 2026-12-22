import { authEmailEventSchema, type AuthEmailEvent } from "@aura/contracts";
import type { PrismaClient } from "@aura/db";
import { renderAuthEmail } from "@aura/email-templates";
import type { Logger } from "@aura/logger";
import { openPayload } from "@aura/queue";
import type { EmailSender } from "./sender.js";

export const MAX_OUTBOX_ATTEMPTS = 5;
const BASE_RETRY_DELAY_MS = 10_000;

export interface OutboxEmailJobData {
  eventId: string;
  attempt: number;
}

export interface EmailProcessorDeps {
  prisma: PrismaClient;
  logger: Logger;
  sender: EmailSender;
  encryptionKey: string;
}

function sanitizeOutboxError(err: unknown, sensitive: readonly string[]): string {
  const raw = err instanceof Error ? err.message : "Email delivery failed";
  let cleaned = raw;
  for (const secret of sensitive) {
    if (secret && cleaned.includes(secret)) {
      cleaned = cleaned.replaceAll(secret, "[REDACTED]");
    }
  }
  return cleaned.slice(0, 500);
}

/**
 * Processes an outbox email job.
 *
 * Delivery guarantee: AT LEAST ONCE.
 * - Resend deduplicates retries using `Idempotency-Key: eventId`.
 * - SMTP can deliver twice if the worker crashes after SMTP accepts the message
 *   and before the database update commits `PUBLISHED`; this is acceptable for auth emails.
 *
 * DB transactions are never held open during external SMTP/HTTP calls.
 */
export async function processEmailOutboxJob(
  deps: EmailProcessorDeps,
  data: OutboxEmailJobData,
): Promise<void> {
  const row = await deps.prisma.outboxEvent.findUnique({
    where: { id: data.eventId },
  });

  if (!row || row.status !== "PROCESSING" || row.attempts !== data.attempt) {
    deps.logger.debug(
      { eventId: data.eventId, jobAttempt: data.attempt, currentStatus: row?.status },
      "Skipping stale or already-handled outbox email job",
    );
    return;
  }

  const payloadObj = row.payloadJson as { sealed?: unknown } | null;
  if (!payloadObj || typeof payloadObj.sealed !== "string") {
    await deps.prisma.outboxEvent.updateMany({
      where: { id: row.id, status: "PROCESSING", attempts: data.attempt },
      data: {
        status: "FAILED",
        payloadJson: {},
        lockedAt: null,
        lastError: "Missing sealed payload",
      },
    });
    return;
  }

  let sensitive: string[] = [];
  try {
    let decrypted: unknown;
    try {
      decrypted = openPayload<unknown>(payloadObj.sealed, deps.encryptionKey, row.id);
    } catch {
      const safeMessage = "Failed to decrypt outbox email payload";
      await deps.prisma.outboxEvent.updateMany({
        where: { id: row.id, status: "PROCESSING", attempts: data.attempt },
        data: {
          status: "FAILED",
          payloadJson: {},
          lockedAt: null,
          lastError: safeMessage,
        },
      });
      deps.logger.error({ eventId: row.id }, safeMessage);
      return;
    }

    const parsed = authEmailEventSchema.safeParse(decrypted);
    if (!parsed.success) {
      const safeMessage = "Invalid outbox email payload schema";
      await deps.prisma.outboxEvent.updateMany({
        where: { id: row.id, status: "PROCESSING", attempts: data.attempt },
        data: {
          status: "FAILED",
          payloadJson: {},
          lockedAt: null,
          lastError: safeMessage,
        },
      });
      deps.logger.error({ eventId: row.id }, safeMessage);
      return;
    }
    const event: AuthEmailEvent = parsed.data;

    sensitive = [event.to, "url" in event ? event.url : ""].filter(Boolean);

    const message = renderAuthEmail(event);
    await deps.sender.send(event.to, message, row.id);

    await deps.prisma.outboxEvent.updateMany({
      where: { id: row.id, status: "PROCESSING", attempts: data.attempt },
      data: {
        status: "PUBLISHED",
        publishedAt: new Date(),
        payloadJson: {},
        lockedAt: null,
        lastError: null,
      },
    });
  } catch (err) {
    const nextAttempts = data.attempt + 1;
    const lastError = sanitizeOutboxError(err, sensitive);

    if (nextAttempts >= MAX_OUTBOX_ATTEMPTS) {
      await deps.prisma.outboxEvent.updateMany({
        where: { id: row.id, status: "PROCESSING", attempts: data.attempt },
        data: {
          status: "FAILED",
          attempts: nextAttempts,
          payloadJson: {},
          lockedAt: null,
          lastError,
        },
      });
      deps.logger.error(
        { eventId: row.id, attempts: nextAttempts },
        "Outbox email permanently failed",
      );
      return;
    }

    const delayMs = BASE_RETRY_DELAY_MS * 2 ** nextAttempts;
    await deps.prisma.outboxEvent.updateMany({
      where: { id: row.id, status: "PROCESSING", attempts: data.attempt },
      data: {
        status: "PENDING",
        attempts: nextAttempts,
        nextAttemptAt: new Date(Date.now() + delayMs),
        lockedAt: null,
        lastError,
      },
    });
    deps.logger.warn(
      { eventId: row.id, attempts: nextAttempts, retryInMs: delayMs },
      "Outbox email scheduled for retry",
    );
  }
}
