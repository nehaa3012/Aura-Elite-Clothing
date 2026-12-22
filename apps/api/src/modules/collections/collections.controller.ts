import type { RequestHandler } from "express";
import {
  createCollectionBodySchema,
  entityIdParamsSchema,
  updateCollectionBodySchema,
} from "@aura/contracts";
import { getAdminAuditContext } from "../admin/admin-helpers.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import { createCollection, listCollections, updateCollection } from "./collections.service.js";

export function createCollectionsController(deps: StaffServiceDeps): {
  list: RequestHandler;
  create: RequestHandler;
  update: RequestHandler;
} {
  return {
    list: async (_req, res) => {
      const items = await listCollections(deps);
      res.json({ items });
    },

    create: async (req, res) => {
      const body = createCollectionBodySchema.parse(req.body);
      const created = await createCollection(deps, body, getAdminAuditContext(deps, req, res));
      res.status(201).json(created);
    },

    update: async (req, res) => {
      const { id } = entityIdParamsSchema.parse(req.params);
      const body = updateCollectionBodySchema.parse(req.body);
      const updated = await updateCollection(deps, id, body, getAdminAuditContext(deps, req, res));
      res.json(updated);
    },
  };
}
