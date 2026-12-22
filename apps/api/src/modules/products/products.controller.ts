import type { RequestHandler } from "express";
import {
  adminProductsQuerySchema,
  createProductBodySchema,
  entityIdParamsSchema,
  generateVariantsBodySchema,
  updateProductBodySchema,
  updateVariantBodySchema,
  variantIdParamsSchema,
} from "@aura/contracts";
import { getAdminAuditContext } from "../admin/admin-helpers.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import {
  archiveProduct,
  createProduct,
  generateVariants,
  getAdminProduct,
  listAdminProducts,
  publishProduct,
  unpublishProduct,
  updateProduct,
  updateVariant,
} from "./products.service.js";

export function createProductsController(deps: StaffServiceDeps): {
  list: RequestHandler;
  getById: RequestHandler;
  create: RequestHandler;
  update: RequestHandler;
  generateVariants: RequestHandler;
  updateVariant: RequestHandler;
  publish: RequestHandler;
  unpublish: RequestHandler;
  archive: RequestHandler;
} {
  return {
    list: async (req, res) => {
      const query = adminProductsQuerySchema.parse(req.query);
      const page = await listAdminProducts(deps, query);
      res.json(page);
    },

    getById: async (req, res) => {
      const { id } = entityIdParamsSchema.parse(req.params);
      const product = await getAdminProduct(deps, id);
      res.json(product);
    },

    create: async (req, res) => {
      const body = createProductBodySchema.parse(req.body);
      const created = await createProduct(deps, body, getAdminAuditContext(deps, req, res));
      res.status(201).json(created);
    },

    update: async (req, res) => {
      const { id } = entityIdParamsSchema.parse(req.params);
      const body = updateProductBodySchema.parse(req.body);
      const updated = await updateProduct(deps, id, body, getAdminAuditContext(deps, req, res));
      res.json(updated);
    },

    generateVariants: async (req, res) => {
      const { id } = entityIdParamsSchema.parse(req.params);
      const body = generateVariantsBodySchema.parse(req.body);
      const items = await generateVariants(deps, id, body, getAdminAuditContext(deps, req, res));
      res.status(201).json({ items });
    },

    updateVariant: async (req, res) => {
      const { variantId } = variantIdParamsSchema.parse(req.params);
      const body = updateVariantBodySchema.parse(req.body);
      const updated = await updateVariant(
        deps,
        variantId,
        body,
        getAdminAuditContext(deps, req, res),
      );
      res.json(updated);
    },

    publish: async (req, res) => {
      const { id } = entityIdParamsSchema.parse(req.params);
      const result = await publishProduct(deps, id, getAdminAuditContext(deps, req, res));
      res.json(result);
    },

    unpublish: async (req, res) => {
      const { id } = entityIdParamsSchema.parse(req.params);
      const result = await unpublishProduct(deps, id, getAdminAuditContext(deps, req, res));
      res.json(result);
    },

    archive: async (req, res) => {
      const { id } = entityIdParamsSchema.parse(req.params);
      const result = await archiveProduct(deps, id, getAdminAuditContext(deps, req, res));
      res.json(result);
    },
  };
}
