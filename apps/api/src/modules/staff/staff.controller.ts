import type { RequestHandler } from "express";
import { createStaffBodySchema, updateStaffBodySchema, uuidSchema } from "@aura/contracts";
import { getRequestId } from "../../middleware/request-id.js";
import { getStaff } from "../../middleware/require-staff.js";
import { hashIp } from "../auth/auth-email.js";
import {
  createStaffMember,
  resetStaffMfa,
  type StaffServiceDeps,
} from "./staff-account.service.js";
import { listStaff, updateStaffMember } from "./staff.service.js";

function staffIpHash(deps: StaffServiceDeps, ip: string | undefined): string | null {
  if (!ip) return null;
  const newestSecret = deps.env.STAFF_AUTH_SECRET[0]!.value;
  return hashIp(ip, newestSecret);
}

export function createStaffController(deps: StaffServiceDeps): {
  list: RequestHandler;
  create: RequestHandler;
  update: RequestHandler;
  resetMfa: RequestHandler;
} {
  return {
    list: async (_req, res) => {
      const items = await listStaff(deps);
      res.json({ items });
    },

    create: async (req, res) => {
      const body = createStaffBodySchema.parse(req.body);
      const actor = getStaff(res);
      const result = await createStaffMember(deps, {
        email: body.email,
        name: body.name,
        actorStaffId: actor.id,
        ipHash: staffIpHash(deps, req.ip),
        requestId: getRequestId(res),
      });
      res.status(201).json(result);
    },

    update: async (req, res) => {
      const id = uuidSchema.parse(req.params["id"]);
      const body = updateStaffBodySchema.parse(req.body);
      const actor = getStaff(res);
      const updated = await updateStaffMember(deps, {
        staffId: id,
        body,
        actorStaffId: actor.id,
        ipHash: staffIpHash(deps, req.ip),
        requestId: getRequestId(res),
      });
      res.json(updated);
    },

    resetMfa: async (req, res) => {
      const id = uuidSchema.parse(req.params["id"]);
      const actor = getStaff(res);
      await resetStaffMfa(deps, {
        staffId: id,
        actorStaffId: actor.id,
        ipHash: staffIpHash(deps, req.ip),
        requestId: getRequestId(res),
      });
      res.status(204).end();
    },
  };
}
