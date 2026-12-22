import type { Request, Response } from "express";
import { slugSchema } from "@aura/contracts";
import { slugify } from "@aura/domain";
import { AppError } from "../../errors/app-error.js";
import { getRequestId } from "../../middleware/request-id.js";
import { getStaff } from "../../middleware/require-staff.js";
import { hashIp } from "../auth/auth-email.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";

export interface AdminAuditContext {
  actorStaffId: string;
  ipHash: string | null;
  requestId: string;
}

export function getAdminAuditContext(
  deps: StaffServiceDeps,
  req: Request,
  res: Response,
): AdminAuditContext {
  const actor = getStaff(res);
  const newestSecret = deps.env.STAFF_AUTH_SECRET[0]!.value;
  return {
    actorStaffId: actor.id,
    ipHash: req.ip ? hashIp(req.ip, newestSecret) : null,
    requestId: getRequestId(res),
  };
}

export function getPrismaErrorCode(err: unknown): string | null {
  if (err && typeof err === "object" && "code" in err && typeof err.code === "string") {
    return err.code;
  }
  return null;
}

export function isPrismaUniqueViolation(err: unknown): boolean {
  return getPrismaErrorCode(err) === "P2002";
}

export function getPrismaUniqueFields(err: unknown): string[] {
  if (
    !err ||
    typeof err !== "object" ||
    !("meta" in err) ||
    !err.meta ||
    typeof err.meta !== "object"
  ) {
    return [];
  }
  const meta = err.meta as Record<string, unknown>;
  const results: string[] = [];
  if (Array.isArray(meta["target"])) {
    results.push(...meta["target"].filter((item): item is string => typeof item === "string"));
  } else if (typeof meta["target"] === "string") {
    results.push(meta["target"]);
  }
  const driverErr = meta["driverAdapterError"];
  if (driverErr && typeof driverErr === "object" && "cause" in driverErr) {
    const cause = (driverErr as { cause?: unknown }).cause;
    if (cause && typeof cause === "object" && "constraint" in cause) {
      const constraint = (cause as { constraint?: unknown }).constraint;
      if (constraint && typeof constraint === "object") {
        const fields = (constraint as { fields?: unknown }).fields;
        if (Array.isArray(fields)) {
          results.push(...fields.filter((item): item is string => typeof item === "string"));
        }
        const index = (constraint as { index?: unknown }).index;
        if (typeof index === "string") {
          results.push(index);
        }
      }
    }
  }
  return results;
}

export function resolveValidatedSlug(
  explicitSlug: string | undefined,
  fallbackName: string,
  maxLength = 220,
): string {
  const candidate = explicitSlug ?? slugify(fallbackName).slice(0, maxLength).replace(/-+$/, "");
  const parsed = slugSchema.max(maxLength).safeParse(candidate);
  if (!parsed.success) {
    throw new AppError({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: "Unable to derive a valid slug. Provide an explicit lowercase kebab-case slug.",
    });
  }
  return parsed.data;
}

export function dedupeIds(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}
