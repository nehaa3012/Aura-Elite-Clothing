import { describe, expect, it } from "vitest";
import {
  escapeCsvCell,
  formatInrFromPaise,
  generateUuidV7,
  invariant,
  toSafeInteger,
} from "./index.js";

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

  it("converts safe bigint and number values via toSafeInteger and rejects unsafe values", () => {
    expect(toSafeInteger(0n, "price")).toBe(0);
    expect(toSafeInteger(249900n, "price")).toBe(249900);
    expect(toSafeInteger(BigInt(Number.MAX_SAFE_INTEGER), "max")).toBe(Number.MAX_SAFE_INTEGER);
    expect(toSafeInteger(BigInt(Number.MIN_SAFE_INTEGER), "min")).toBe(Number.MIN_SAFE_INTEGER);
    expect(toSafeInteger(42, "count")).toBe(42);

    expect(() => toSafeInteger(BigInt(Number.MAX_SAFE_INTEGER) + 1n, "sizeBytes")).toThrow(
      /sizeBytes.*MAX_SAFE_INTEGER/,
    );
    expect(() => toSafeInteger(BigInt(Number.MIN_SAFE_INTEGER) - 1n, "delta")).toThrow(
      /delta.*MAX_SAFE_INTEGER/,
    );
    expect(() => toSafeInteger(1.5, "floatVal")).toThrow(/floatVal/);
    expect(() => toSafeInteger(Number.MAX_SAFE_INTEGER + 1, "unsafeNum")).toThrow(/unsafeNum/);
  });

  it("neutralizes spreadsheet formula injection in escapeCsvCell", () => {
    expect(escapeCsvCell("=cmd|' /C calc'!A0")).toBe("'=cmd|' /C calc'!A0");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-1")).toBe("'-1");
    expect(escapeCsvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(escapeCsvCell("\tleading-tab")).toBe("'\tleading-tab");
    expect(escapeCsvCell("\rleading-cr")).toBe("'\rleading-cr");
    expect(escapeCsvCell("Obsidian Black Linen Blazer")).toBe("Obsidian Black Linen Blazer");
    expect(escapeCsvCell("")).toBe("");
  });
});
