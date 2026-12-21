import { Router } from "express";
import { requireOrigin } from "../../middleware/origin-check.js";
import { getStaff, requireStaff } from "../../middleware/require-staff.js";
import { createAttributesRouter } from "../attributes/attributes.routes.js";
import { createAuditRouter } from "../audit/audit.routes.js";
import { createCategoriesRouter } from "../categories/categories.routes.js";
import { createCatalogImportsRouter } from "../catalog-imports/catalog-imports.routes.js";
import type { CatalogImportServiceDeps } from "../catalog-imports/catalog-imports.service.js";
import { createCollectionsRouter } from "../collections/collections.routes.js";
import { createInventoryRouter } from "../inventory/inventory.routes.js";
import { createMediaRouter } from "../media/media.routes.js";
import { createProductsRouter, createVariantsRouter } from "../products/products.routes.js";
import { createSizeGuidesRouter } from "../size-guides/size-guides.routes.js";
import { createStaffRouter } from "../staff/staff.routes.js";

/**
 * Every `/api/v1/admin/*` route (outside `/admin/auth/*`) MUST be mounted here
 * so none can bypass `Cache-Control: no-store`, strict `Origin` checking, or
 * active admin + MFA verification.
 */
export function createAdminRouter(deps: CatalogImportServiceDeps): Router {
  const router = Router();

  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  router.use(requireOrigin(deps.env.ADMIN_URL));
  router.use(requireStaff(deps));

  router.get("/me", (_req, res) => {
    const staff = getStaff(res);
    res.json({
      id: staff.id,
      name: staff.name,
      email: staff.email,
    });
  });

  router.use("/staff", createStaffRouter(deps));
  router.use("/audit-logs", createAuditRouter(deps));
  router.use("/categories", createCategoriesRouter(deps));
  router.use("/collections", createCollectionsRouter(deps));
  router.use("/attributes", createAttributesRouter(deps));
  router.use("/size-guides", createSizeGuidesRouter(deps));
  router.use("/products", createCatalogImportsRouter(deps));
  router.use("/products", createProductsRouter(deps));
  router.use("/variants", createVariantsRouter(deps));
  router.use("/media", createMediaRouter(deps));
  router.use("/inventory", createInventoryRouter(deps));

  return router;
}
