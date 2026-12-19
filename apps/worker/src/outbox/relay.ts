import type { PrismaClient } from "@aura/db";
import type { Logger } from "@aura/logger";

export interface OutboxRelayOptions {
  prisma: PrismaClient;
  logger: Logger;
  pollIntervalMs: number;
}

/**
 * Outbox Relay foundation (Phase 1).
 * Event-to-queue dispatch handlers using SELECT ... FOR UPDATE SKIP LOCKED
 * will be registered incrementally starting in Phase 2 (emails) and Phase 6 (payments/orders).
 */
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
      const pendingCount = await options.prisma.outboxEvent.count({
        where: { status: "PENDING" },
      });
      if (pendingCount > 0) {
        options.logger.debug({ pendingCount }, "Pending outbox events awaiting Phase 2+ handlers");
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
