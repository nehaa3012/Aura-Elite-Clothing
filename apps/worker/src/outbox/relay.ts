import type { Queue } from "bullmq";
import type { PrismaClient } from "@aura/db";
import type { Logger } from "@aura/logger";
import { MAX_OUTBOX_ATTEMPTS, type OutboxEmailJobData } from "../email/processor.js";

const BATCH_SIZE = 20;
const STALE_PROCESSING_MINUTES = 5;

const AUTH_EMAIL_EVENT_TYPES = [
  "customer.verify-email",
  "customer.reset-password",
  "customer.signup-attempt",
  "staff.set-password",
  "staff.reset-password",
  "staff.mfa-reset",
] as const;

interface ClaimedOutboxRow {
  id: string;
  event_type: string;
  attempts: number;
  was_abandoned: boolean;
}

export interface OutboxRelayDeps {
  prisma: PrismaClient;
  emailQueue: Queue<OutboxEmailJobData>;
  logger: Logger;
}

/**
 * Claims due PENDING rows and abandoned PROCESSING rows (> 5 min) using
 * SELECT ... FOR UPDATE SKIP LOCKED, then enqueues BullMQ jobs outside the DB lock.
 */
export async function relayOutboxOnce(deps: OutboxRelayDeps): Promise<number> {
  const claimed = await deps.prisma.$queryRaw<ClaimedOutboxRow[]>`
    WITH candidates AS (
      SELECT id, status, attempts
      FROM outbox_events
      WHERE event_type = ANY(${[...AUTH_EMAIL_EVENT_TYPES]}::text[])
        AND (
          (status = 'PENDING' AND next_attempt_at <= NOW())
          OR (status = 'PROCESSING' AND locked_at < NOW() - (${STALE_PROCESSING_MINUTES} * INTERVAL '1 minute'))
        )
      ORDER BY next_attempt_at ASC
      LIMIT ${BATCH_SIZE}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE outbox_events oe
    SET
      attempts = CASE WHEN c.status = 'PROCESSING' THEN c.attempts + 1 ELSE c.attempts END,
      status = CASE
        WHEN c.status = 'PROCESSING' AND c.attempts + 1 >= ${MAX_OUTBOX_ATTEMPTS} THEN 'FAILED'::outbox_status
        ELSE 'PROCESSING'::outbox_status
      END,
      payload_json = CASE
        WHEN c.status = 'PROCESSING' AND c.attempts + 1 >= ${MAX_OUTBOX_ATTEMPTS} THEN '{}'::jsonb
        ELSE oe.payload_json
      END,
      last_error = CASE
        WHEN c.status = 'PROCESSING' AND c.attempts + 1 >= ${MAX_OUTBOX_ATTEMPTS} THEN 'Exceeded maximum attempts after abandonment'
        ELSE oe.last_error
      END,
      locked_at = CASE
        WHEN c.status = 'PROCESSING' AND c.attempts + 1 >= ${MAX_OUTBOX_ATTEMPTS} THEN NULL
        ELSE NOW()
      END
    FROM candidates c
    WHERE oe.id = c.id
    RETURNING oe.id, oe.event_type, oe.attempts, (c.status = 'PROCESSING') AS was_abandoned
  `;

  let enqueued = 0;
  for (const row of claimed) {
    if (row.was_abandoned && row.attempts >= MAX_OUTBOX_ATTEMPTS) {
      deps.logger.error(
        { eventId: row.id, attempts: row.attempts },
        "Abandoned outbox email marked FAILED",
      );
      continue;
    }

    await deps.emailQueue.add(
      row.event_type,
      { eventId: row.id, attempt: row.attempts },
      {
        jobId: `${row.id}-${row.attempts}`,
        attempts: 1,
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
    enqueued += 1;
  }

  return enqueued;
}

export interface OutboxRelayOptions extends OutboxRelayDeps {
  pollIntervalMs: number;
}

export function startOutboxRelay(options: OutboxRelayOptions): () => void {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;

  const scheduleNext = (): void => {
    if (stopped) return;
    timer = setTimeout(() => {
      void tick();
    }, options.pollIntervalMs);
    timer.unref();
  };

  const tick = async (): Promise<void> => {
    if (stopped) return;
    try {
      const count = await relayOutboxOnce(options);
      if (count > 0) {
        options.logger.debug({ count }, "Relayed outbox email events to queue");
      }
    } catch (err) {
      options.logger.error({ err }, "Outbox relay tick failed");
    } finally {
      scheduleNext();
    }
  };

  options.logger.info({ pollIntervalMs: options.pollIntervalMs }, "Outbox relay initialized");
  scheduleNext();

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
