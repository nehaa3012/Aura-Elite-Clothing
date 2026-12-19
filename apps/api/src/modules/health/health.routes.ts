import { Router, type Request, type Response } from "express";
import type { HealthLiveResponse, HealthReadyResponse } from "@aura/contracts";
import type { Logger } from "@aura/logger";

export interface HealthCheckDeps {
  pingDatabase: () => Promise<void>;
  pingRedis: () => Promise<void>;
}

async function runCheck(
  dependency: string,
  logger: Logger,
  fn: () => Promise<void>,
): Promise<{ status: "ok" | "error"; latencyMs: number }> {
  const start = performance.now();
  try {
    await fn();
    return { status: "ok", latencyMs: Math.round(performance.now() - start) };
  } catch (err) {
    // The endpoint is public: log the cause, never return it.
    logger.error({ err, dependency }, "Readiness check failed");
    return { status: "error", latencyMs: Math.round(performance.now() - start) };
  }
}

export function createHealthRouter(deps: HealthCheckDeps, logger: Logger): Router {
  const router = Router();

  router.get("/live", (_req: Request, res: Response<HealthLiveResponse>) => {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({
      status: "ok",
      service: "aura-api",
      timestamp: new Date().toISOString(),
    });
  });

  router.get("/ready", async (_req: Request, res: Response<HealthReadyResponse>) => {
    res.setHeader("Cache-Control", "no-store");
    const [database, redis] = await Promise.all([
      runCheck("database", logger, deps.pingDatabase),
      runCheck("redis", logger, deps.pingRedis),
    ]);

    const ready = database.status === "ok" && redis.status === "ok";
    res.status(ready ? 200 : 503).json({
      status: ready ? "ready" : "degraded",
      service: "aura-api",
      timestamp: new Date().toISOString(),
      checks: { database, redis },
    });
  });

  return router;
}
