import { describe, expect, it } from "vitest";
import { openPayload, sealPayload } from "./sealed-payload.js";

const KEY = "k".repeat(32);
const EVENT_ID = "01950f3c-0000-7000-8000-000000000001";
const OTHER_EVENT_ID = "01950f3c-0000-7000-8000-000000000002";

describe("sealed outbox payloads", () => {
  it("round-trips data and hides secrets from the sealed string", () => {
    const payload = {
      type: "customer.verify-email",
      to: "asha@example.com",
      name: "Asha",
      url: "https://auraelite.in/verify-email?token=super-secret-token",
    };

    const sealed = sealPayload(payload, KEY, EVENT_ID);
    expect(sealed.startsWith("v1:")).toBe(true);
    expect(sealed).not.toContain(payload.url);
    expect(sealed).not.toContain(payload.to);
    expect(openPayload<typeof payload>(sealed, KEY, EVENT_ID)).toEqual(payload);
  });

  it("rejects tampered ciphertext", () => {
    const sealed = sealPayload({ url: "https://example.com/reset?token=abc" }, KEY, EVENT_ID);
    const raw = Buffer.from(sealed.slice(3), "base64url");
    raw[raw.length - 1] = (raw[raw.length - 1] ?? 0) ^ 0x01;
    const tampered = `v1:${raw.toString("base64url")}`;

    expect(() => openPayload(tampered, KEY, EVENT_ID)).toThrow();
  });

  it("rejects payloads opened with a different eventId", () => {
    const sealed = sealPayload({ url: "https://example.com/reset?token=abc" }, KEY, EVENT_ID);
    expect(() => openPayload(sealed, KEY, OTHER_EVENT_ID)).toThrow();
  });

  it("rejects wrong key or unsupported version", () => {
    const sealed = sealPayload({ hello: "world" }, KEY, EVENT_ID);
    expect(() => openPayload(sealed, "x".repeat(32), EVENT_ID)).toThrow();
    expect(() => openPayload("v2:abcdef", KEY, EVENT_ID)).toThrow(/Unsupported/);
  });
});
