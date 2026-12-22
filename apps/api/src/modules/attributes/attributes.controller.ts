import type { RequestHandler } from "express";
import {
  createAttributeBodySchema,
  createAttributeValueBodySchema,
  entityIdParamsSchema,
  updateAttributeBodySchema,
} from "@aura/contracts";
import { getAdminAuditContext } from "../admin/admin-helpers.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import {
  createAttribute,
  createAttributeValue,
  listAttributes,
  updateAttribute,
} from "./attributes.service.js";

export function createAttributesController(deps: StaffServiceDeps): {
  list: RequestHandler;
  create: RequestHandler;
  update: RequestHandler;
  createValue: RequestHandler;
} {
  return {
    list: async (_req, res) => {
      const items = await listAttributes(deps);
      res.json({ items });
    },

    create: async (req, res) => {
      const body = createAttributeBodySchema.parse(req.body);
      const created = await createAttribute(deps, body, getAdminAuditContext(deps, req, res));
      res.status(201).json(created);
    },

    update: async (req, res) => {
      const { id } = entityIdParamsSchema.parse(req.params);
      const body = updateAttributeBodySchema.parse(req.body);
      const updated = await updateAttribute(deps, id, body, getAdminAuditContext(deps, req, res));
      res.json(updated);
    },

    createValue: async (req, res) => {
      const { id } = entityIdParamsSchema.parse(req.params);
      const body = createAttributeValueBodySchema.parse(req.body);
      const created = await createAttributeValue(
        deps,
        id,
        body,
        getAdminAuditContext(deps, req, res),
      );
      res.status(201).json(created);
    },
  };
}
