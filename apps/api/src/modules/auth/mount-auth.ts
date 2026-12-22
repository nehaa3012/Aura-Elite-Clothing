import type { Request, RequestHandler, Response } from "express";
import type { ApiErrorCode } from "@aura/contracts";
import { stripQuery, type Logger } from "@aura/logger";
import { getRequestId } from "../../middleware/request-id.js";

export const CLIENT_IP_HEADER = "x-aura-client-ip";
const MAX_AUTH_BODY_BYTES = 100 * 1024;
const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export interface MountAuthOptions {
  basePath: string;
  origin: string;
  allowedRoutes: ReadonlySet<string>;
  logger?: Logger;
}

function sendEnvelopeError(
  res: Response,
  statusCode: number,
  code: ApiErrorCode,
  message: string,
  details?: unknown,
): void {
  res.setHeader("Cache-Control", "no-store");
  res.status(statusCode).json({
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
      requestId: getRequestId(res),
    },
  });
}

function stripTokenDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripTokenDeep);
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === "token") continue;
      out[k] = stripTokenDeep(v);
    }
    return out;
  }
  return value;
}

function mapBetterAuthError(
  status: number,
  rawBody: Record<string, unknown> | null,
): { statusCode: number; code: ApiErrorCode; message: string } {
  const rawCode = typeof rawBody?.["code"] === "string" ? rawBody["code"] : "";
  const rawMessage = typeof rawBody?.["message"] === "string" ? rawBody["message"] : "";

  if (
    rawCode === "INVALID_EMAIL_OR_PASSWORD" ||
    rawCode === "USER_NOT_FOUND" ||
    rawCode === "CREDENTIAL_ACCOUNT_NOT_FOUND"
  ) {
    return {
      statusCode: 401,
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password.",
    };
  }
  if (rawCode === "EMAIL_NOT_VERIFIED") {
    return {
      statusCode: 403,
      code: "EMAIL_NOT_VERIFIED",
      message: "Please verify your email address before signing in.",
    };
  }
  if (rawCode === "INVALID_TOKEN" || rawCode === "TOKEN_EXPIRED") {
    return {
      statusCode: 400,
      code: "INVALID_TOKEN",
      message: "This link is invalid or has expired.",
    };
  }
  if (
    rawCode === "INVALID_TWO_FACTOR_CODE" ||
    rawCode === "INVALID_BACKUP_CODE" ||
    rawCode === "INVALID_CODE"
  ) {
    return {
      statusCode: 401,
      code: "INVALID_MFA_CODE",
      message: "Invalid verification code.",
    };
  }
  if (rawCode === "MFA_CODE_REUSED") {
    return {
      statusCode: 401,
      code: "MFA_CODE_REUSED",
      message: "That code was already used. Wait for the next one.",
    };
  }
  if (rawCode === "MFA_STEP_UP_REQUIRED") {
    return {
      statusCode: 401,
      code: "MFA_STEP_UP_REQUIRED",
      message: "Recent MFA verification is required.",
    };
  }
  if (rawCode === "RATE_LIMITED" || status === 429) {
    return {
      statusCode: 429,
      code: "RATE_LIMITED",
      message: rawMessage || "Too many requests. Please try again later.",
    };
  }
  if (rawCode === "PROVIDER_UNAVAILABLE" || status === 503) {
    return {
      statusCode: 503,
      code: "PROVIDER_UNAVAILABLE",
      message: "Authentication service is temporarily unavailable.",
    };
  }
  if (rawCode === "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE" || rawCode === "ACCOUNT_LOCKED") {
    return {
      statusCode: 429,
      code: "RATE_LIMITED",
      message: rawMessage || "Too many failed attempts. Please try again later.",
    };
  }
  if (status === 401) {
    return {
      statusCode: 401,
      code: "UNAUTHENTICATED",
      message: rawMessage || "Authentication is required.",
    };
  }
  if (status === 403) {
    return {
      statusCode: 403,
      code: "FORBIDDEN",
      message: rawMessage || "Access denied.",
    };
  }
  if (status === 404) {
    return {
      statusCode: 404,
      code: "NOT_FOUND",
      message: "The requested resource was not found.",
    };
  }
  if (status === 409) {
    return {
      statusCode: 409,
      code: "CONFLICT",
      message: rawMessage || "Request conflicts with current state.",
    };
  }
  if (status >= 400 && status < 500) {
    return {
      statusCode: status,
      code: "VALIDATION_ERROR",
      message: rawMessage || "Invalid request.",
    };
  }
  return {
    statusCode: 500,
    code: "INTERNAL_ERROR",
    message: "An unexpected error occurred.",
  };
}

function readRawBody(req: Request): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const declaredLength = req.header("content-length");
    if (declaredLength !== undefined) {
      const parsed = Number(declaredLength);
      if (Number.isFinite(parsed) && parsed > MAX_AUTH_BODY_BYTES) {
        req.resume();
        reject(new Error("BODY_TOO_LARGE"));
        return;
      }
    }

    const chunks: Buffer[] = [];
    let total = 0;
    let oversized = false;

    req.on("data", (chunk: Buffer) => {
      if (oversized) return;
      total += chunk.length;
      if (total > MAX_AUTH_BODY_BYTES) {
        oversized = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (oversized) {
        reject(new Error("BODY_TOO_LARGE"));
        return;
      }
      resolve(Buffer.concat(chunks));
    });
    req.on("error", reject);
  });
}

function normalizeSubPath(originalUrl: string, basePath: string): string {
  const url = new URL(originalUrl, "http://localhost");
  const normalizedBase = basePath.endsWith("/") ? basePath.slice(0, -1) : basePath;
  if (!url.pathname.startsWith(normalizedBase)) {
    return url.pathname;
  }
  const rest = url.pathname.slice(normalizedBase.length);
  if (rest.length === 0) return "/";
  return rest.length > 1 && rest.endsWith("/") ? rest.slice(0, -1) : rest;
}

export function mountAuth(
  auth: { handler(req: globalThis.Request): Promise<globalThis.Response> },
  options: MountAuthOptions,
): RequestHandler {
  return async (req, res) => {
    res.setHeader("Cache-Control", "no-store");

    const method = req.method.toUpperCase();
    const subPath = normalizeSubPath(req.originalUrl, options.basePath);
    const routeKey = `${method} ${subPath}`;

    if (!options.allowedRoutes.has(routeKey)) {
      sendEnvelopeError(res, 404, "NOT_FOUND", "The requested resource was not found.");
      return;
    }

    if (WRITE_METHODS.has(method)) {
      const origin = req.header("origin");
      if (!origin || origin !== options.origin) {
        sendEnvelopeError(res, 403, "CSRF_INVALID", "Request origin is not allowed.");
        return;
      }
    }

    try {
      const protocol = req.protocol || "http";
      const host = req.get("host") ?? "localhost";
      const targetUrl = new URL(req.originalUrl, `${protocol}://${host}`);

      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (key.toLowerCase() === CLIENT_IP_HEADER) continue;
        if (typeof value === "string") {
          headers.set(key, value);
        } else if (Array.isArray(value)) {
          for (const item of value) {
            headers.append(key, item);
          }
        }
      }
      // Overwrite with Express-resolved req.ip (respecting TRUST_PROXY_HOPS)
      headers.set(CLIENT_IP_HEADER, req.ip ?? "");

      const init: RequestInit = {
        method,
        headers,
      };
      if (method !== "GET" && method !== "HEAD") {
        const body = await readRawBody(req);
        if (body.length > 0) {
          init.body = new Uint8Array(body);
        }
      }

      const webRequest = new globalThis.Request(targetUrl.toString(), init);
      const webResponse = await auth.handler(webRequest);

      // Copy cookies and selected headers (never let Better Auth override Cache-Control)
      const setCookies = webResponse.headers.getSetCookie();
      if (setCookies.length > 0) {
        res.setHeader("Set-Cookie", setCookies);
      }
      const retryAfter = webResponse.headers.get("retry-after");
      if (retryAfter) {
        res.setHeader("Retry-After", retryAfter);
      }
      const location = webResponse.headers.get("location");
      if (location) {
        res.setHeader("Location", location);
      }

      const contentType = webResponse.headers.get("content-type") ?? "";
      if (webResponse.status >= 400) {
        let parsed: Record<string, unknown> | null = null;
        if (contentType.includes("application/json")) {
          try {
            parsed = (await webResponse.json()) as Record<string, unknown>;
          } catch {
            parsed = null;
          }
        }
        const mapped = mapBetterAuthError(webResponse.status, parsed);
        sendEnvelopeError(res, mapped.statusCode, mapped.code, mapped.message);
        return;
      }

      res.status(webResponse.status);
      if (contentType.includes("application/json")) {
        const json = await webResponse.json();
        res.json(stripTokenDeep(json));
        return;
      }

      const text = await webResponse.text();
      if (contentType) {
        res.setHeader("Content-Type", contentType);
      }
      res.send(text);
    } catch (err) {
      if (err instanceof Error && err.message === "BODY_TOO_LARGE") {
        sendEnvelopeError(res, 413, "VALIDATION_ERROR", "Request payload is too large.");
        return;
      }
      options.logger?.error(
        { err, requestId: getRequestId(res), path: stripQuery(req.originalUrl) },
        "Unhandled auth route error",
      );
      sendEnvelopeError(res, 500, "INTERNAL_ERROR", "An unexpected error occurred.");
    }
  };
}
