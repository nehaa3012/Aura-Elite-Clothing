import type { RequestHandler } from "express";
import { z } from "zod";
import {
  attributeDisplayTypeSchema,
  createAttributeBodySchema,
  createAttributeValueBodySchema,
  entityIdParamsSchema,
} from "@aura/contracts";
import { getAdminAuditContext } from "../admin/admin-helpers.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import {
  createAttribute,
  createAttributeValue,
  listAttributes,
  updateAttribute,
} from "./attributes.service.js";

// Local strict schema because @aura/contracts only ships createAttributeBodySchema.
const updateAttributeBodySchema = z
  .strictObject({
    code: z
      .string()
      .trim()
      .toLowerCase()
      .min(1)
      .max(40)
      .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, "Attribute code must be lowercase alphanumeric.")
      .optional(),
    name: z.string().trim().min(1).max(80).optional(),
    displayType: attributeDisplayTypeSchema.optional(),
    isVariantAxis: z.boolean().optional(),
    sortOrder: z.number().int().min(0).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided.",
  });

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
