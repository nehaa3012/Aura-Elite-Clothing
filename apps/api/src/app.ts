import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { ApiEnv } from "@aura/config";
import { stripQuery, type Logger } from "@aura/logger";
import { createErrorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { getRequestId, requestIdMiddleware } from "./middleware/request-id.js";
import { createHealthRouter, type HealthCheckDeps } from "./modules/health/health.routes.js";

export interface CreateAppOptions {
  env: ApiEnv;
  logger: Logger;
  healthChecks: HealthCheckDeps;
}

export function createApp({ env, logger, healthChecks }: CreateAppOptions): Express {
  const app = express();
  app.disable("x-powered-by");

  app.use(requestIdMiddleware);
  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => getRequestId(res),
      serializers: {
        req: (req: { id?: unknown; method?: string; url?: string }) => ({
          id: req.id,
          method: req.method,
          path: typeof req.url === "string" ? stripQuery(req.url) : req.url,
        }),
      },
      autoLogging: {
        ignore: (req) => req.url === "/api/v1/health/live",
      },
    }),
  );

  app.use(helmet());

  const allowedOrigins = new Set([env.STOREFRONT_URL, env.ADMIN_URL]);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      allowedHeaders: [
        "Content-Type",
        "Authorization",
        "X-CSRF-Token",
        "Idempotency-Key",
        "X-Request-Id",
      ],
      exposedHeaders: ["X-Request-Id"],
    }),
  );

  // Raw webhook routes will be registered BEFORE express.json() in Phase 6.
  app.use(express.json({ limit: "100kb" }));

  const v1Router = express.Router();
  v1Router.use("/health", createHealthRouter(healthChecks, logger));

  app.use("/api/v1", v1Router);

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
