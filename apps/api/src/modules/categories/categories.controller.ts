import type { RequestHandler } from "express";
import {
  createCategoryBodySchema,
  entityIdParamsSchema,
  updateCategoryBodySchema,
} from "@aura/contracts";
import { getAdminAuditContext } from "../admin/admin-helpers.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import { createCategory, listCategories, updateCategory } from "./categories.service.js";

export function createCategoriesController(deps: StaffServiceDeps): {
  list: RequestHandler;
  create: RequestHandler;
  update: RequestHandler;
} {
  return {
    list: async (_req, res) => {
      const items = await listCategories(deps);
      res.json({ items });
    },

    create: async (req, res) => {
      const body = createCategoryBodySchema.parse(req.body);
      const created = await createCategory(deps, body, getAdminAuditContext(deps, req, res));
      res.status(201).json(created);
    },

    update: async (req, res) => {
      const { id } = entityIdParamsSchema.parse(req.params);
      const body = updateCategoryBodySchema.parse(req.body);
      const updated = await updateCategory(deps, id, body, getAdminAuditContext(deps, req, res));
      res.json(updated);
    },
  };
}
