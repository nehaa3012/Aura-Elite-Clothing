import { fromNodeHeaders } from "better-auth/node";
import type { RequestHandler } from "express";
import { AppError } from "../errors/app-error.js";
import type { StaffServiceDeps } from "../modules/staff/staff-account.service.js";
import { isRecentMfa } from "../modules/auth/staff-auth.js";
import { createRateLimiter } from "./rate-limit.js";

const RL_ADMIN_LIMIT = 180;
const RL_ADMIN_WINDOW_SEC = 60;

export interface AuthenticatedStaff {
  id: string;
  name: string;
  email: string;
  sessionId: string;
  mfaVerifiedAt: Date;
}

export function requireStaff(deps: StaffServiceDeps): RequestHandler {
  const rateLimiter = createRateLimiter(deps.redis);

  return async (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");

    try {
      const session = await deps.staffAuth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      });

      if (!session) {
        next(
          new AppError({
            statusCode: 401,
            code: "UNAUTHENTICATED",
            message: "Admin authentication is required.",
          }),
        );
        return;
      }

      const [staff, dbSession] = await Promise.all([
        deps.prisma.staffUser.findUnique({
          where: { id: session.user.id },
          select: { id: true, name: true, email: true, status: true, twoFactorEnabled: true },
        }),
        deps.prisma.staffSession.findUnique({
          where: { id: session.session.id },
          select: { id: true, mfaVerifiedAt: true },
        }),
      ]);

      if (!staff || staff.status !== "ACTIVE" || !dbSession) {
        next(
          new AppError({
            statusCode: 401,
            code: "UNAUTHENTICATED",
            message: "Admin authentication is required.",
          }),
        );
        return;
      }

      if (!staff.twoFactorEnabled || !dbSession.mfaVerifiedAt) {
        next(
          new AppError({
            statusCode: 403,
            code: "MFA_ENROLMENT_REQUIRED",
            message: "Two-factor authentication must be enabled before accessing admin routes.",
          }),
        );
        return;
      }

      try {
        const limit = await rateLimiter.consume(
          `rl:admin:${dbSession.id}`,
          RL_ADMIN_LIMIT,
          RL_ADMIN_WINDOW_SEC,
        );
        if (!limit.allowed) {
          res.setHeader("Retry-After", String(limit.retryAfterSec));
          next(
            new AppError({
              statusCode: 429,
              code: "RATE_LIMITED",
              message: "Too many admin requests. Please slow down.",
            }),
          );
          return;
        }
      } catch (err) {
        deps.logger.error({ err }, "Admin rate limit check failed (Redis)");
        next(
          new AppError({
            statusCode: 503,
            code: "PROVIDER_UNAVAILABLE",
            message: "Admin service is temporarily unavailable.",
          }),
        );
        return;
      }

      const authenticated: AuthenticatedStaff = {
        id: staff.id,
        name: staff.name,
        email: staff.email,
        sessionId: dbSession.id,
        mfaVerifiedAt: dbSession.mfaVerifiedAt,
      };
      res.locals["staff"] = authenticated;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireRecentMfa(): RequestHandler {
  return (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    const staff = res.locals["staff"] as AuthenticatedStaff | undefined;
    if (!staff || !isRecentMfa(staff.mfaVerifiedAt)) {
      next(
        new AppError({
          statusCode: 401,
          code: "MFA_STEP_UP_REQUIRED",
          message: "Recent MFA verification is required.",
        }),
      );
      return;
    }
    next();
  };
}

export function getStaff(res: { locals: Record<string, unknown> }): AuthenticatedStaff {
  return res.locals["staff"] as AuthenticatedStaff;
}
