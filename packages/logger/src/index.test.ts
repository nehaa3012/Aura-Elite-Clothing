import { Writable } from "node:stream";
import pino from "pino";
import { describe, expect, it } from "vitest";
import { REDACT_PATHS, stripQuery } from "./index.js";

function captureLogger() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      lines.push(chunk.toString());
      callback();
    },
  });
  const logger = pino({ redact: { paths: REDACT_PATHS, censor: "[REDACTED]" } }, stream);
  return { logger, lines };
}

describe("logger redaction", () => {
  it("strips query strings and fragments from logged URLs", () => {
    expect(stripQuery("/api/v1/auth/verify-email?token=SECRET&foo=bar")).toBe(
      "/api/v1/auth/verify-email",
    );
    expect(stripQuery("/api/v1/auth/verify-email#frag")).toBe("/api/v1/auth/verify-email");
    expect(stripQuery("/api/v1/health/live")).toBe("/api/v1/health/live");
  });

  it("redacts sensitive auth fields at the top level and one level down", () => {
    const { logger, lines } = captureLogger();
    logger.info({
      url: "https://auraelite.in/reset?token=SECRET_URL",
      to: "asha@example.com",
      code: "123456",
      backupCodes: ["aaaa-bbbb"],
      totpURI: "otpauth://totp/Aura:admin?secret=TOPSECRET",
      nested: {
        url: "https://auraelite.in/verify?token=NESTED_URL",
        to: "nested@example.com",
        code: "654321",
        backupCodes: ["cccc-dddd"],
        totpURI: "otpauth://totp/Aura:nested?secret=NESTEDSECRET",
      },
    });

    const output = lines.join("");
    for (const secret of [
      "SECRET_URL",
      "asha@example.com",
      "123456",
      "aaaa-bbbb",
      "TOPSECRET",
      "NESTED_URL",
      "nested@example.com",
      "654321",
      "cccc-dddd",
      "NESTEDSECRET",
    ]) {
      expect(output).not.toContain(secret);
    }
    expect(output).toContain("[REDACTED]");
  });
});
