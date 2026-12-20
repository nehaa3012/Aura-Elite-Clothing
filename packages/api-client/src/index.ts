import { apiErrorResponseSchema, type ApiErrorCode } from "@aura/contracts";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly requestId: string;
  readonly details?: unknown;

  constructor(params: {
    status: number;
    code: ApiErrorCode;
    message: string;
    requestId: string;
    details?: unknown;
  }) {
    super(params.message);
    this.name = "ApiClientError";
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId;
    this.details = params.details;
  }
}

export interface ApiClientConfig {
  baseUrl: string;
  defaultHeaders?: Record<string, string>;
}

export function createApiClient(config: ApiClientConfig) {
  const normalizedBase = config.baseUrl.replace(/\/+$/, "");

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const url = `${normalizedBase}${path.startsWith("/") ? path : `/${path}`}`;
    const response = await fetch(url, {
      ...init,
      credentials: init.credentials ?? "include",
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...config.defaultHeaders,
        ...init.headers,
      },
    });

    if (!response.ok) {
      const requestId = response.headers.get("x-request-id") ?? "unknown";
      let rawBody: unknown;
      try {
        rawBody = await response.json();
      } catch {
        rawBody = undefined;
      }

      const parsed = apiErrorResponseSchema.safeParse(rawBody);
      if (parsed.success) {
        throw new ApiClientError({
          status: response.status,
          code: parsed.data.error.code,
          message: parsed.data.error.message,
          requestId: parsed.data.error.requestId,
          details: parsed.data.error.details,
        });
      }

      throw new ApiClientError({
        status: response.status,
        code: "INTERNAL_ERROR",
        message: response.statusText || "Request failed",
        requestId,
      });
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  return { request };
}

export { readAuthError, type AuthErrorInfo } from "./auth-error.js";
