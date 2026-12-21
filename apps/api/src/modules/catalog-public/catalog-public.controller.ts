import { createHash } from "node:crypto";
import type { Request, RequestHandler, Response } from "express";
import {
  publicProductsQuerySchema,
  searchQuerySchema,
  searchSuggestQuerySchema,
  slugParamsSchema,
} from "@aura/contracts";
import {
  getCategoryBySlug,
  getCollectionBySlug,
  getProductBySlug,
  getRelatedProducts,
  listCategories,
  listCollections,
  listProducts,
  searchCatalog,
  suggestCatalog,
  type PublicCatalogDeps,
} from "./catalog-public.service.js";

const PUBLIC_CACHE_CONTROL = "public, s-maxage=60, stale-while-revalidate=300";

function sendCachedJson(req: Request, res: Response, payload: unknown): void {
  const body = JSON.stringify(payload);
  const etag = `"${createHash("sha256").update(body).digest("hex")}"`;

  res.setHeader("Cache-Control", PUBLIC_CACHE_CONTROL);
  res.setHeader("ETag", etag);

  const ifNoneMatch = req.headers["if-none-match"];
  if (typeof ifNoneMatch === "string") {
    const candidates = ifNoneMatch.split(",").map((token) => token.trim());
    if (candidates.includes("*") || candidates.includes(etag) || candidates.includes(`W/${etag}`)) {
      res.status(304).end();
      return;
    }
  }

  res.type("application/json").status(200).send(body);
}

export function createPublicCatalogController(deps: PublicCatalogDeps): {
  listProducts: RequestHandler;
  getProduct: RequestHandler;
  getRelatedProducts: RequestHandler;
  listCategories: RequestHandler;
  getCategory: RequestHandler;
  listCollections: RequestHandler;
  getCollection: RequestHandler;
  search: RequestHandler;
  suggest: RequestHandler;
} {
  return {
    listProducts: async (req, res) => {
      const query = publicProductsQuerySchema.parse(req.query);
      const page = await listProducts(deps, query);
      sendCachedJson(req, res, page);
    },

    getProduct: async (req, res) => {
      const { slug } = slugParamsSchema.parse(req.params);
      const product = await getProductBySlug(deps, slug);
      sendCachedJson(req, res, product);
    },

    getRelatedProducts: async (req, res) => {
      const { slug } = slugParamsSchema.parse(req.params);
      const items = await getRelatedProducts(deps, slug);
      sendCachedJson(req, res, { items });
    },

    listCategories: async (req, res) => {
      const items = await listCategories(deps);
      sendCachedJson(req, res, { items });
    },

    getCategory: async (req, res) => {
      const { slug } = slugParamsSchema.parse(req.params);
      const category = await getCategoryBySlug(deps, slug);
      sendCachedJson(req, res, category);
    },

    listCollections: async (req, res) => {
      const items = await listCollections(deps);
      sendCachedJson(req, res, { items });
    },

    getCollection: async (req, res) => {
      const { slug } = slugParamsSchema.parse(req.params);
      const collection = await getCollectionBySlug(deps, slug);
      sendCachedJson(req, res, collection);
    },

    search: async (req, res) => {
      const query = searchQuerySchema.parse(req.query);
      const result = await searchCatalog(deps, query);
      sendCachedJson(req, res, result);
    },

    suggest: async (req, res) => {
      const query = searchSuggestQuerySchema.parse(req.query);
      const result = await suggestCatalog(deps, query);
      sendCachedJson(req, res, result);
    },
  };
}
