import { Router } from "express";
import { requireOrigin } from "../../middleware/origin-check.js";
import { getStaff, requireStaff } from "../../middleware/require-staff.js";
import { createAuditRouter } from "../audit/audit.routes.js";
import { createStaffRouter } from "../staff/staff.routes.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";

/**
 * Every `/api/v1/admin/*` route (outside `/admin/auth/*`) MUST be mounted here
 * so none can bypass `Cache-Control: no-store`, strict `Origin` checking, or
 * active admin + MFA verification.
 */
export function createAdminRouter(deps: StaffServiceDeps): Router {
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

  return router;
}
