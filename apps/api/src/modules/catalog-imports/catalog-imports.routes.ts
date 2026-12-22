import { Router } from "express";
import { requireRecentMfa } from "../../middleware/require-staff.js";
import { createCatalogImportsController } from "./catalog-imports.controller.js";
import type { CatalogImportServiceDeps } from "./catalog-imports.service.js";

/**
 * Mounted under `/api/v1/admin/products` BEFORE `createProductsRouter` so
 * `/import-csv`, `/import-csv/:id`, and `/export-csv` are never captured by `/:id`.
 */
export function createCatalogImportsRouter(deps: CatalogImportServiceDeps): Router {
  const router = Router();
  const controller = createCatalogImportsController(deps);

  router.post("/import-csv/presign", requireRecentMfa(), controller.presignImport);
  router.post("/import-csv", requireRecentMfa(), controller.importCsv);
  router.get("/import-csv/:id", controller.getImportJob);
  router.get("/export-csv", controller.exportCsv);

  return router;
}
