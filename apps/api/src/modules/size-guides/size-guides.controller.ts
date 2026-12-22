import type { RequestHandler } from "express";
import {
  createSizeGuideBodySchema,
  entityIdParamsSchema,
  updateSizeGuideBodySchema,
} from "@aura/contracts";
import { getAdminAuditContext } from "../admin/admin-helpers.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import { createSizeGuide, listSizeGuides, updateSizeGuide } from "./size-guides.service.js";

export function createSizeGuidesController(deps: StaffServiceDeps): {
  list: RequestHandler;
  create: RequestHandler;
  update: RequestHandler;
} {
  return {
    list: async (_req, res) => {
      const items = await listSizeGuides(deps);
      res.json({ items });
    },

    create: async (req, res) => {
      const body = createSizeGuideBodySchema.parse(req.body);
      const created = await createSizeGuide(deps, body, getAdminAuditContext(deps, req, res));
      res.status(201).json(created);
    },

    update: async (req, res) => {
      const { id } = entityIdParamsSchema.parse(req.params);
      const body = updateSizeGuideBodySchema.parse(req.body);
      const updated = await updateSizeGuide(deps, id, body, getAdminAuditContext(deps, req, res));
      res.json(updated);
    },
  };
}
