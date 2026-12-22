import { createHash } from "node:crypto";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { generateUuidV7 } from "@aura/utils";
import { createRateLimiter } from "../../middleware/rate-limit.js";
import type { AuthDeps } from "./auth-deps.js";
import { buildFrontendAuthUrl, enqueueAuthEmail, hashIp } from "./auth-email.js";
import { CLIENT_IP_HEADER } from "./mount-auth.js";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, passwordConfig } from "./password.js";

export const CUSTOMER_AUTH_BASE_PATH = "/api/v1/auth";

export const CUSTOMER_ALLOWED_ROUTES = new Set<string>([
  "POST /sign-up/email",
  "POST /sign-in/email",
  "POST /sign-out",
  "GET /get-session",
  "POST /send-verification-email",
  "GET /verify-email",
  "POST /request-password-reset",
  "POST /reset-password",
]);

const RATE_LIMITED_PATHS = new Set<string>([
  "/sign-up/email",
  "/sign-in/email",
  "/send-verification-email",
  "/request-password-reset",
  "/reset-password",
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

const URL_IN_NAME_PATTERN =
  /https?:\/\/|www\.|ftp:\/\/|mailto:|\b[a-z0-9-]+\.[a-z]{2,24}\/\S*|\b[a-z0-9-]{2,}\.(?:com|net|org|io|co|in|ly|me|gg|xyz|info|biz|shop|online|site|link|click|app|dev|example|edu|gov|tv|cc|tk|ml|ga|cf|gq|top|vip|club|pro|live|store|page|to|is|ai|uk|us|de|ru|cn|jp|fr|br|au|ca)\b/i;

function validateSignUpFields(body: Record<string, unknown>): void {
  const rawName = body["name"];
  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (name.length < 1 || name.length > 120) {
    throw new APIError("BAD_REQUEST", {
      code: "VALIDATION_ERROR",
      message: "Name must be between 1 and 120 characters.",
    });
  }
  if (hasControlChar(name) || URL_IN_NAME_PATTERN.test(name)) {
    throw new APIError("BAD_REQUEST", {
      code: "VALIDATION_ERROR",
      message: "Name contains disallowed characters or links.",
    });
  }
  body["name"] = name;

  const rawImage = body["image"];
  if (rawImage !== undefined && rawImage !== null && rawImage !== "") {
    if (typeof rawImage !== "string") {
      throw new APIError("BAD_REQUEST", {
        code: "VALIDATION_ERROR",
        message: "Profile image URL must be a valid http or https URL.",
      });
    }
    try {
      const parsed = new URL(rawImage);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        throw new Error("bad protocol");
      }
    } catch {
      throw new APIError("BAD_REQUEST", {
        code: "VALIDATION_ERROR",
        message: "Profile image URL must be a valid http or https URL.",
      });
    }
  }
}

export function createCustomerAuth(deps: AuthDeps) {
  const rateLimiter = createRateLimiter(deps.redis);
  const isLocal = deps.env.NODE_ENV === "development" || deps.env.NODE_ENV === "test";

  return betterAuth({
    appName: "Aura Elite Clothing",
    baseURL: deps.env.API_URL,
    basePath: CUSTOMER_AUTH_BASE_PATH,
    secret: deps.env.CUSTOMER_AUTH_SECRET,
    trustedOrigins: [deps.env.STOREFRONT_URL],
    database: prismaAdapter(deps.prisma, {
      provider: "postgresql",
      transaction: true,
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 3600,
      password: passwordConfig,
      sendResetPassword: async ({ user, token }) => {
        const url = buildFrontendAuthUrl(deps.env.STOREFRONT_URL, "/reset-password", token);
        await enqueueAuthEmail(
          deps,
          {
            type: "customer.reset-password",
            to: user.email,
            name: user.name,
            url,
          },
          user.id,
        );
      },
      onExistingUserSignUp: async ({ user }) => {
        await enqueueAuthEmail(
          deps,
          {
            type: "customer.signup-attempt",
            to: user.email,
            name: user.name,
          },
          user.id,
        );
      },
      customSyntheticUser: ({ coreFields, additionalFields, id }) => ({
        ...coreFields,
        image: coreFields.image ?? null,
        ...additionalFields,
        id,
      }),
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, token }) => {
        const url = buildFrontendAuthUrl(deps.env.STOREFRONT_URL, "/verify-email", token);
        await enqueueAuthEmail(
          deps,
          {
            type: "customer.verify-email",
            to: user.email,
            name: user.name,
            url,
          },
          user.id,
        );
      },
    },
    verification: {
      storeIdentifier: "hashed",
    },
    session: {
      expiresIn: 14 * 24 * 60 * 60,
      updateAge: 24 * 60 * 60,
    },
    rateLimit: {
      enabled: false,
    },
    telemetry: {
      enabled: false,
    },
    advanced: {
      cookiePrefix: "aec_cust",
      useSecureCookies: !isLocal,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: !isLocal,
        path: "/",
      },
      ipAddress: {
        ipAddressHeaders: [CLIENT_IP_HEADER],
      },
      backgroundTasks: {
        handler: (promise: Promise<unknown>) => {
          void promise.catch((err: unknown) => {
            deps.logger.error({ err }, "Customer auth background task failed");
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
            if (!session.ipAddress) return;
            return {
              data: {
                ...session,
                ipAddress: hashIp(session.ipAddress, deps.env.CUSTOMER_AUTH_SECRET),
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

        if (ctx.path === "/sign-up/email" && body) {
          validateSignUpFields(body);
        }

        if (RATE_LIMITED_PATHS.has(ctx.path)) {
          const clientIp = ctx.headers?.get(CLIENT_IP_HEADER) ?? "unknown";
          const ipKey = sha256Short(clientIp);

          try {
            const ipCheck = await rateLimiter.consume(`rl:cust:ip:${ipKey}`, 30, 60);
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
                `rl:cust:pair:${ctx.path}:${ipKey}:${emailKey}`,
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
            deps.logger.error({ err, path: ctx.path }, "Auth rate limit check failed (Redis)");
            throw new APIError("SERVICE_UNAVAILABLE", {
              code: "PROVIDER_UNAVAILABLE",
              message: "Authentication service is temporarily unavailable.",
            });
          }
        }

        return { context: ctx };
      }),
    },
  });
}

export type CustomerAuth = ReturnType<typeof createCustomerAuth>;
