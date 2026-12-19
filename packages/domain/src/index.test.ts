import { describe, expect, it } from "vitest";
import { allocateByLargestRemainder, money } from "./index.js";

describe("domain money helpers", () => {
  it("constructs integer paise money and rejects floats", () => {
    expect(money(199900)).toEqual({ amountPaise: 199900, currency: "INR" });
    expect(() => money(1999.5)).toThrow(RangeError);
  });

  it("allocates odd paise deterministically with exact sum", () => {
    expect(allocateByLargestRemainder(100, [1, 1, 1])).toEqual([34, 33, 33]);
    const parts = allocateByLargestRemainder(10001, [2500, 3750, 3750]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(10001);
  });

  it("handles negative adjustments with exact sum", () => {
    const parts = allocateByLargestRemainder(-100, [1, 1, 1]);
    expect(parts).toEqual([-34, -33, -33]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(-100);
  });
});
