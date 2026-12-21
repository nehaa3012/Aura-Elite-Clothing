import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { ApiEnv } from "@aura/config";
import { stripQuery, type Logger } from "@aura/logger";
import { createErrorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { getRequestId, requestIdMiddleware } from "./middleware/request-id.js";
import { createAdminRouter } from "./modules/admin/admin-router.js";
import { createPublicCatalogRouters } from "./modules/catalog-public/catalog-public.routes.js";
import type { PublicCatalogDeps } from "./modules/catalog-public/catalog-public.service.js";
import {
  CUSTOMER_ALLOWED_ROUTES,
  CUSTOMER_AUTH_BASE_PATH,
  type CustomerAuth,
} from "./modules/auth/customer-auth.js";
import { mountAuth } from "./modules/auth/mount-auth.js";
import {
  STAFF_ALLOWED_ROUTES,
  STAFF_AUTH_BASE_PATH,
  type StaffAuth,
} from "./modules/auth/staff-auth.js";
import { createHealthRouter, type HealthCheckDeps } from "./modules/health/health.routes.js";
import { createMeRouter } from "./modules/me/me.routes.js";
import type { CatalogImportServiceDeps } from "./modules/catalog-imports/catalog-imports.service.js";

export interface CreateAppOptions {
  env: ApiEnv;
  logger: Logger;
  healthChecks: HealthCheckDeps;
  customerAuth?: CustomerAuth;
  staffAuth?: StaffAuth;
  adminDeps?: CatalogImportServiceDeps;
  catalogDeps?: PublicCatalogDeps;
}

export function createApp({
  env,
  logger,
  healthChecks,
  customerAuth,
  staffAuth,
  adminDeps,
  catalogDeps,
}: CreateAppOptions): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", env.TRUST_PROXY_HOPS);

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

  const makeCors = (allowed: ReadonlySet<string>) =>
    cors({
      origin: (origin, callback) => {
        if (!origin || allowed.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key", "X-Request-Id"],
      exposedHeaders: ["X-Request-Id", "Retry-After"],
    });

  const storefrontCors = makeCors(new Set([env.STOREFRONT_URL]));
  const adminCors = makeCors(new Set([env.ADMIN_URL]));
  const sharedCors = makeCors(new Set([env.STOREFRONT_URL, env.ADMIN_URL]));

  // Auth routes must be registered BEFORE express.json().
  // Scope CORS per surface so same-site subdomains cannot cross-read cookies via GET.
  if (customerAuth) {
    app.all(
      `${CUSTOMER_AUTH_BASE_PATH}/*splat`,
      storefrontCors,
      mountAuth(customerAuth, {
        basePath: CUSTOMER_AUTH_BASE_PATH,
        origin: env.STOREFRONT_URL,
        allowedRoutes: CUSTOMER_ALLOWED_ROUTES,
        logger,
      }),
    );
  }
  if (staffAuth) {
    app.all(
      `${STAFF_AUTH_BASE_PATH}/*splat`,
      adminCors,
      mountAuth(staffAuth, {
        basePath: STAFF_AUTH_BASE_PATH,
        origin: env.ADMIN_URL,
        allowedRoutes: STAFF_ALLOWED_ROUTES,
        logger,
      }),
    );
  }

  // Raw webhook routes will be registered BEFORE express.json() in Phase 6.
  app.use(express.json({ limit: "100kb" }));

  const v1Router = express.Router();
  v1Router.use("/health", sharedCors, createHealthRouter(healthChecks, logger));
  if (customerAuth) {
    v1Router.use("/me", storefrontCors, createMeRouter(customerAuth));
  }
  if (adminDeps) {
    v1Router.use("/admin", adminCors, createAdminRouter(adminDeps));
  }

  const resolvedCatalogDeps =
    catalogDeps ??
    (adminDeps
      ? { prisma: adminDeps.prisma, redis: adminDeps.redis, logger: adminDeps.logger }
      : undefined);
  if (resolvedCatalogDeps) {
    const catalogRouters = createPublicCatalogRouters(resolvedCatalogDeps);
    v1Router.use("/products", storefrontCors, catalogRouters.products);
    v1Router.use("/categories", storefrontCors, catalogRouters.categories);
    v1Router.use("/collections", storefrontCors, catalogRouters.collections);
    v1Router.use("/search", storefrontCors, catalogRouters.search);
  }

  app.use("/api/v1", v1Router);

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
