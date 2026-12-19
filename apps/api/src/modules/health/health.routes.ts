import { Router, type Request, type Response } from "express";
import type { HealthLiveResponse, HealthReadyResponse } from "@aura/contracts";

export interface HealthCheckDeps {
  pingDatabase: () => Promise<void>;
  pingRedis: () => Promise<void>;
}

async function runCheck(
  fn: () => Promise<void>,
): Promise<{ status: "ok" | "error"; latencyMs: number; error?: string }> {
  const start = performance.now();
  try {
    await fn();
    return { status: "ok", latencyMs: Math.round(performance.now() - start) };
  } catch (err) {
    return {
      status: "error",
      latencyMs: Math.round(performance.now() - start),
      error: err instanceof Error ? err.message : "Health check failed",
    };
  }
}

export function createHealthRouter(deps: HealthCheckDeps): Router {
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
      runCheck(deps.pingDatabase),
      runCheck(deps.pingRedis),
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
