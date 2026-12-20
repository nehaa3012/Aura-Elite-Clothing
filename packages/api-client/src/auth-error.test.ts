import { describe, expect, it } from "vitest";
import { readAuthError } from "./auth-error.js";

describe("readAuthError", () => {
  it("extracts code and message from our standard API error envelope", () => {
    expect(
      readAuthError({
        error: {
          code: "EMAIL_NOT_VERIFIED",
          message: "Please verify your email address before signing in.",
          requestId: "req-123",
        },
      }),
    ).toEqual({
      code: "EMAIL_NOT_VERIFIED",
      message: "Please verify your email address before signing in.",
    });
  });

  it("extracts direct Better Auth client error shape when code matches ApiErrorCode", () => {
    expect(
      readAuthError({
        code: "MFA_CODE_REUSED",
        message: "That code was already used. Wait for the next one.",
      }),
    ).toEqual({
      code: "MFA_CODE_REUSED",
      message: "That code was already used. Wait for the next one.",
    });
  });

  it("extracts code and message from real better-fetch error shape with status and statusText", () => {
    expect(
      readAuthError({
        error: {
          code: "EMAIL_NOT_VERIFIED",
          message: "Please verify your email address before signing in.",
          requestId: "req-456",
        },
        status: 403,
        statusText: "Forbidden",
      }),
    ).toEqual({
      code: "EMAIL_NOT_VERIFIED",
      message: "Please verify your email address before signing in.",
    });

    expect(
      readAuthError({
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password.",
        status: 401,
        statusText: "Unauthorized",
      }),
    ).toEqual({
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password.",
    });
  });

  it("falls back to INTERNAL_ERROR for network or unknown errors", () => {
    expect(readAuthError(null).code).toBe("INTERNAL_ERROR");
    expect(readAuthError(new Error("Network down"))).toEqual({
      code: "INTERNAL_ERROR",
      message: "Network down",
    });
    expect(readAuthError("unexpected").code).toBe("INTERNAL_ERROR");
  });
});
