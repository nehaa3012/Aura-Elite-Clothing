import { Router } from "express";
import { auditLogsQuerySchema } from "@aura/contracts";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import { listAuditLogsPage } from "./audit.repository.js";

export function createAuditRouter(deps: StaffServiceDeps): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const query = auditLogsQuerySchema.parse(req.query);
    const page = await listAuditLogsPage(deps.prisma, query);
    res.json(page);
  });

  return router;
}
