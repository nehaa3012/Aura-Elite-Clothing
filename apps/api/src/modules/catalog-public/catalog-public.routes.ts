import { Router, type RequestHandler } from "express";
import { AppError } from "../../errors/app-error.js";
import { createRateLimiter } from "../../middleware/rate-limit.js";
import { createPublicCatalogController } from "./catalog-public.controller.js";
import type { PublicCatalogDeps } from "./catalog-public.service.js";

const RL_PUBLIC_READ_LIMIT = 120;
const RL_PUBLIC_READ_WINDOW_SEC = 60;

function createPublicReadRateLimit(deps: PublicCatalogDeps): RequestHandler {
  const rateLimiter = createRateLimiter(deps.redis);

  return async (req, res, next) => {
    const ip = req.ip || "unknown";
    try {
      const result = await rateLimiter.consume(
        `rl:public:${ip}`,
        RL_PUBLIC_READ_LIMIT,
        RL_PUBLIC_READ_WINDOW_SEC,
      );
      if (!result.allowed) {
        res.setHeader("Retry-After", String(result.retryAfterSec));
        next(
          new AppError({
            statusCode: 429,
            code: "RATE_LIMITED",
            message: "Too many requests. Please slow down.",
          }),
        );
        return;
      }
      next();
    } catch (err) {
      deps.logger.error({ err }, "Public catalog rate limit check failed (Redis)");
      next(
        new AppError({
          statusCode: 503,
          code: "PROVIDER_UNAVAILABLE",
          message: "Catalog service is temporarily unavailable.",
        }),
      );
    }
  };
}

export interface PublicCatalogRouters {
  products: Router;
  categories: Router;
  collections: Router;
  search: Router;
}

export function createPublicCatalogRouters(deps: PublicCatalogDeps): PublicCatalogRouters {
  const rateLimit = createPublicReadRateLimit(deps);
  const controller = createPublicCatalogController(deps);

  const products = Router();
  products.use(rateLimit);
  products.get("/", controller.listProducts);
  products.get("/:slug", controller.getProduct);
  products.get("/:slug/related", controller.getRelatedProducts);

  const categories = Router();
  categories.use(rateLimit);
  categories.get("/", controller.listCategories);
  categories.get("/:slug", controller.getCategory);

  const collections = Router();
  collections.use(rateLimit);
  collections.get("/", controller.listCollections);
  collections.get("/:slug", controller.getCollection);

  const search = Router();
  search.use(rateLimit);
  search.get("/", controller.search);
  search.get("/suggest", controller.suggest);

  return { products, categories, collections, search };
}
