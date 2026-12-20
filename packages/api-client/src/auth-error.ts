import { apiErrorCodeSchema, apiErrorResponseSchema, type ApiErrorCode } from "@aura/contracts";

export interface AuthErrorInfo {
  code: ApiErrorCode;
  message: string;
}

/**
 * Normalizes errors returned by Better Auth client calls or fetch failures
 * into our standard `{ code, message }` shape.
 */
export function readAuthError(error: unknown): AuthErrorInfo {
  if (error !== null && typeof error === "object") {
    const envelope = apiErrorResponseSchema.safeParse(error);
    if (envelope.success) {
      return {
        code: envelope.data.error.code,
        message: envelope.data.error.message,
      };
    }

    const record = error as Record<string, unknown>;
    const nestedEnvelope = apiErrorResponseSchema.safeParse(record["error"]);
    if (nestedEnvelope.success) {
      return {
        code: nestedEnvelope.data.error.code,
        message: nestedEnvelope.data.error.message,
      };
    }

    const rawCode = record["code"];
    const rawMessage = record["message"];
    const parsedCode = apiErrorCodeSchema.safeParse(rawCode);
    if (parsedCode.success && typeof rawMessage === "string" && rawMessage.length > 0) {
      return {
        code: parsedCode.data,
        message: rawMessage,
      };
    }

    if (typeof rawMessage === "string" && rawMessage.length > 0) {
      return {
        code: "INTERNAL_ERROR",
        message: rawMessage,
      };
    }
  }

  return {
    code: "INTERNAL_ERROR",
    message: "Unable to complete request. Please try again.",
  };
}
