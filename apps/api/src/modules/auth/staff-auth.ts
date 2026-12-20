import { createHash } from "node:crypto";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { twoFactor } from "better-auth/plugins/two-factor";
import { generateUuidV7 } from "@aura/utils";
import { createRateLimiter } from "../../middleware/rate-limit.js";
import type { AuthDeps } from "./auth-deps.js";
import { buildFrontendAuthUrl, enqueueAuthEmail, hashIp } from "./auth-email.js";
import { CLIENT_IP_HEADER } from "./mount-auth.js";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  hashPassword,
  passwordConfig,
  verifyPassword,
} from "./password.js";
import { claimTotpCode } from "./totp-guard.js";

export const STAFF_AUTH_BASE_PATH = "/api/v1/admin/auth";
export const RECENT_MFA_WINDOW_MS = 15 * 60 * 1000;
export const STAFF_SESSION_SECONDS = 12 * 60 * 60;

export const STAFF_ALLOWED_ROUTES = new Set<string>([
  "POST /sign-in/email",
  "POST /sign-out",
  "GET /get-session",
  "POST /request-password-reset",
  "POST /reset-password",
  "POST /two-factor/enable",
  "POST /two-factor/verify-totp",
  "POST /two-factor/verify-backup-code",
  "POST /two-factor/generate-backup-codes",
]);

const EMAIL_RATE_LIMITED_PATHS = new Set<string>([
  "/sign-in/email",
  "/request-password-reset",
  "/reset-password",
]);

const MFA_VERIFY_PATHS = new Set<string>([
  "/two-factor/verify-totp",
  "/two-factor/verify-backup-code",
]);

function sha256Short(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function isRecentMfa(mfaVerifiedAt: Date | null | undefined): boolean {
  if (!mfaVerifiedAt) return false;
  return Date.now() - mfaVerifiedAt.getTime() <= RECENT_MFA_WINDOW_MS;
}

async function resolveStaffIdForMfa(ctx: {
  context: {
    secret: string;
    createAuthCookie: (name: string) => { name: string };
    internalAdapter: {
      findVerificationValue: (id: string) => Promise<{ value: string; expiresAt: Date } | null>;
    };
  };
  getSignedCookie: (name: string, secret: string) => Promise<string | false | null>;
}): Promise<string | null> {
  const session = await getSessionFromCtx(
    ctx as unknown as Parameters<typeof getSessionFromCtx>[0],
  );
  if (session?.user?.id) {
    return session.user.id;
  }

  const twoFactorCookie = ctx.context.createAuthCookie("two_factor");
  const signedCookie = await ctx.getSignedCookie(twoFactorCookie.name, ctx.context.secret);
  if (typeof signedCookie !== "string" || !signedCookie) return null;

  const verification = await ctx.context.internalAdapter.findVerificationValue(signedCookie);
  if (!verification || new Date(verification.expiresAt).getTime() <= Date.now()) {
    return null;
  }
  return verification.value;
}

let dummyPasswordHashPromise: Promise<string> | null = null;
function getDummyPasswordHash(): Promise<string> {
  if (!dummyPasswordHashPromise) {
    dummyPasswordHashPromise = hashPassword("aura-dummy-constant-timing-password!");
  }
  return dummyPasswordHashPromise;
}

export function createStaffAuth(deps: AuthDeps) {
  const rateLimiter = createRateLimiter(deps.redis);
  const isLocal = deps.env.NODE_ENV === "development" || deps.env.NODE_ENV === "test";
  const newestSecret = deps.env.STAFF_AUTH_SECRET[0]!.value;

  return betterAuth({
    appName: "Aura Elite Admin",
    baseURL: deps.env.API_URL,
    basePath: STAFF_AUTH_BASE_PATH,
    secrets: deps.env.STAFF_AUTH_SECRET,
    trustedOrigins: [deps.env.ADMIN_URL],
    database: prismaAdapter(deps.prisma, {
      provider: "postgresql",
      transaction: true,
    }),
    user: { modelName: "staffUser" },
    session: {
      modelName: "staffSession",
      expiresIn: STAFF_SESSION_SECONDS,
      disableSessionRefresh: true,
      additionalFields: {
        mfaVerifiedAt: {
          type: "date",
          required: false,
          input: false,
        },
      },
    },
    account: { modelName: "staffAccount" },
    verification: {
      modelName: "staffVerification",
      storeIdentifier: "hashed",
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      requireEmailVerification: false,
      autoSignIn: false,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 3600,
      password: passwordConfig,
      sendResetPassword: async ({ user, token }) => {
        const url = buildFrontendAuthUrl(deps.env.ADMIN_URL, "/reset-password", token);
        await enqueueAuthEmail(
          deps,
          {
            type: "staff.reset-password",
            to: user.email,
            name: user.name,
            url,
          },
          user.id,
        );
      },
    },
    plugins: [
      twoFactor({
        issuer: "Aura Elite Clothing Admin",
        twoFactorTable: "staffTwoFactor",
        accountLockout: {
          enabled: true,
          maxFailedAttempts: 10,
          durationSeconds: 900,
        },
      }),
    ],
    rateLimit: {
      enabled: false,
    },
    telemetry: {
      enabled: false,
    },
    advanced: {
      cookiePrefix: "aec_admin",
      useSecureCookies: !isLocal,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "strict",
        secure: !isLocal,
        path: "/",
      },
      ipAddress: {
        ipAddressHeaders: [CLIENT_IP_HEADER],
      },
      backgroundTasks: {
        handler: (promise: Promise<unknown>) => {
          void promise.catch((err: unknown) => {
            deps.logger.error({ err }, "Staff auth background task failed");
          });
        },
      },
      database: {
        generateId: () => generateUuidV7(),
      },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const staff = await deps.prisma.staffUser.findUnique({
              where: { id: session.userId },
              select: { status: true },
            });
            if (!staff || staff.status !== "ACTIVE") {
              throw new APIError("UNAUTHORIZED", {
                code: "INVALID_EMAIL_OR_PASSWORD",
                message: "Invalid email or password.",
              });
            }

            if (!session.ipAddress) return;
            return {
              data: {
                ...session,
                ipAddress: hashIp(session.ipAddress, newestSecret),
              },
            };
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const body = ctx.body as Record<string, unknown> | undefined;
        let normalizedEmail: string | undefined;

        if (body && typeof body["email"] === "string") {
          if (hasControlChar(body["email"])) {
            throw new APIError("BAD_REQUEST", {
              code: "VALIDATION_ERROR",
              message: "Invalid email address.",
            });
          }
          normalizedEmail = body["email"].trim().toLowerCase();
          body["email"] = normalizedEmail;
        }

        // Disable "trust this device" explicitly (deleting the field doesn't work because Better Auth merges original body back in).
        if (body && "trustDevice" in body) {
          body["trustDevice"] = false;
        }

        // Email + IP rate limits (fail closed on Redis failure) MUST run before checking account status
        // so disabled accounts cannot be distinguished by missing 429 responses.
        if (EMAIL_RATE_LIMITED_PATHS.has(ctx.path)) {
          const clientIp = ctx.headers?.get(CLIENT_IP_HEADER) ?? "unknown";
          const ipKey = sha256Short(clientIp);
          try {
            const ipCheck = await rateLimiter.consume(`rl:staff:ip:${ipKey}`, 30, 60);
            if (!ipCheck.allowed) {
              throw new APIError(
                "TOO_MANY_REQUESTS",
                {
                  code: "RATE_LIMITED",
                  message: "Too many requests. Please try again later.",
                },
                { "Retry-After": String(ipCheck.retryAfterSec) },
              );
            }
            if (normalizedEmail) {
              const emailKey = sha256Short(normalizedEmail);
              const pairCheck = await rateLimiter.consume(
                `rl:staff:pair:${ctx.path}:${ipKey}:${emailKey}`,
                5,
                60,
              );
              if (!pairCheck.allowed) {
                throw new APIError(
                  "TOO_MANY_REQUESTS",
                  {
                    code: "RATE_LIMITED",
                    message: "Too many requests. Please try again later.",
                  },
                  { "Retry-After": String(pairCheck.retryAfterSec) },
                );
              }
            }
          } catch (err) {
            if (err instanceof APIError) throw err;
            deps.logger.error({ err, path: ctx.path }, "Staff rate limit check failed (Redis)");
            throw new APIError("SERVICE_UNAVAILABLE", {
              code: "PROVIDER_UNAVAILABLE",
              message: "Authentication service is temporarily unavailable.",
            });
          }
        }

        // Hide DISABLED status during password sign-in with the exact same 401 and Argon2id work as unknown/wrong password.
        if (ctx.path === "/sign-in/email" && normalizedEmail) {
          const staff = await deps.prisma.staffUser.findUnique({
            where: { email: normalizedEmail },
            select: { status: true },
          });
          if (staff && staff.status !== "ACTIVE") {
            const candidatePassword =
              body && typeof body["password"] === "string" ? body["password"] : "";
            const dummyHash = await getDummyPasswordHash();
            await verifyPassword({ hash: dummyHash, password: candidatePassword }).catch(
              () => false,
            );
            throw new APIError("UNAUTHORIZED", {
              code: "INVALID_EMAIL_OR_PASSWORD",
              message: "Invalid email or password.",
            });
          }
        }

        // Block re-enrolling MFA when it is already enabled.
        if (ctx.path === "/two-factor/enable") {
          const session = await getSessionFromCtx(ctx);
          if (session?.user?.id) {
            const staff = await deps.prisma.staffUser.findUnique({
              where: { id: session.user.id },
              select: { twoFactorEnabled: true },
            });
            if (staff?.twoFactorEnabled) {
              throw new APIError("CONFLICT", {
                code: "CONFLICT",
                message: "Two-factor authentication is already enabled.",
              });
            }
          }
        }

        // Require recent MFA (<15m) to regenerate backup codes.
        if (ctx.path === "/two-factor/generate-backup-codes") {
          const session = await getSessionFromCtx(ctx);
          if (!session?.session?.id) {
            throw new APIError("UNAUTHORIZED", {
              code: "UNAUTHENTICATED",
              message: "Authentication is required.",
            });
          }
          const dbSession = await deps.prisma.staffSession.findUnique({
            where: { id: session.session.id },
            select: { mfaVerifiedAt: true },
          });
          if (!isRecentMfa(dbSession?.mfaVerifiedAt)) {
            throw new APIError("UNAUTHORIZED", {
              code: "MFA_STEP_UP_REQUIRED",
              message: "Recent MFA verification is required.",
            });
          }
        }

        // MFA rate limit (5/min per staffId) + TOTP replay guard (enrolment, login, and step-up).
        if (MFA_VERIFY_PATHS.has(ctx.path)) {
          const staffId = await resolveStaffIdForMfa(ctx);
          if (staffId) {
            try {
              const mfaLimit = await rateLimiter.consume(`rl:staff:mfa:${staffId}`, 5, 60);
              if (!mfaLimit.allowed) {
                throw new APIError(
                  "TOO_MANY_REQUESTS",
                  {
                    code: "RATE_LIMITED",
                    message: "Too many verification attempts. Please try again later.",
                  },
                  { "Retry-After": String(mfaLimit.retryAfterSec) },
                );
              }

              if (
                ctx.path === "/two-factor/verify-totp" &&
                body &&
                typeof body["code"] === "string"
              ) {
                const claimed = await claimTotpCode(
                  deps.redis,
                  staffId,
                  body["code"],
                  newestSecret,
                );
                if (!claimed) {
                  throw new APIError("UNAUTHORIZED", {
                    code: "MFA_CODE_REUSED",
                    message: "That code was already used. Wait for the next one.",
                  });
                }
              }
            } catch (err) {
              if (err instanceof APIError) throw err;
              deps.logger.error({ err, path: ctx.path }, "Staff MFA guard failed (Redis)");
              throw new APIError("SERVICE_UNAVAILABLE", {
                code: "PROVIDER_UNAVAILABLE",
                message: "Authentication service is temporarily unavailable.",
              });
            }
          }
        }

        return { context: ctx };
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (!MFA_VERIFY_PATHS.has(ctx.path)) return;

        const returned = ctx.context.returned;
        // Skip failed MFA responses (Better Auth returns APIError in `returned`).
        if (returned instanceof APIError || returned instanceof Error) return;
        if (returned === undefined || returned === null) return;

        const returnedObj = returned as { token?: unknown };
        const newSessionId = ctx.context.newSession?.session?.id;
        const newSessionToken = ctx.context.newSession?.session?.token;
        const returnedToken = typeof returnedObj.token === "string" ? returnedObj.token : undefined;

        try {
          if (newSessionId) {
            const updated = await deps.prisma.staffSession.updateMany({
              where: { id: newSessionId },
              data: { mfaVerifiedAt: new Date() },
            });
            if (updated.count !== 1) {
              throw new Error("Expected to stamp mfaVerifiedAt on new staff session");
            }
          } else if (newSessionToken || returnedToken) {
            const updated = await deps.prisma.staffSession.updateMany({
              where: { token: newSessionToken ?? returnedToken },
              data: { mfaVerifiedAt: new Date() },
            });
            if (updated.count !== 1) {
              throw new Error("Expected to stamp mfaVerifiedAt on staff session");
            }
          } else {
            const existing = await getSessionFromCtx(ctx);
            if (!existing?.session?.id) {
              throw new Error("Expected a staff session to stamp mfaVerifiedAt");
            }
            const updated = await deps.prisma.staffSession.updateMany({
              where: { id: existing.session.id },
              data: { mfaVerifiedAt: new Date() },
            });
            if (updated.count !== 1) {
              throw new Error("Expected to stamp mfaVerifiedAt on active staff session");
            }
          }
        } catch (err) {
          deps.logger.error({ err, path: ctx.path }, "Failed to stamp mfaVerifiedAt (fail closed)");
          // Fail closed: strip any Set-Cookie headers so an unstamped session is never returned.
          ctx.context.responseHeaders?.delete("set-cookie");
          throw new APIError("INTERNAL_SERVER_ERROR", {
            code: "INTERNAL_ERROR",
            message: "Unable to complete MFA verification.",
          });
        }
      }),
    },
  });
}

export type StaffAuth = ReturnType<typeof createStaffAuth>;
