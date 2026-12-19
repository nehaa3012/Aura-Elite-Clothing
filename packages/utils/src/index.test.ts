import { describe, expect, it } from "vitest";
import { formatInrFromPaise, generateUuidV7, invariant } from "./index.js";

const UUID_V7_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("utils", () => {
  it("generates valid RFC 9562 UUIDv7 strings", () => {
    const id = generateUuidV7();
    expect(id).toMatch(UUID_V7_REGEX);
    expect(generateUuidV7()).not.toBe(id);
  });

  it("formats INR paise cleanly without unexpected decimals", () => {
    expect(formatInrFromPaise(249900)).toBe("₹2,499");
    expect(formatInrFromPaise(249950)).toBe("₹2,499.50");
    expect(formatInrFromPaise(10000000)).toBe("₹1,00,000");
  });

  it("throws on failed invariant", () => {
    expect(() => invariant(false, "boom")).toThrow("Invariant violation: boom");
  });
});
