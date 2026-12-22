export const CURRENCY_INR = "INR" as const;
export type CurrencyCode = typeof CURRENCY_INR;

export interface Money {
  readonly amountPaise: number;
  readonly currency: CurrencyCode;
}

export function assertSafePaise(value: number, label = "amountPaise"): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer (paise), received: ${value}`);
  }
}

export function money(amountPaise: number, currency: CurrencyCode = CURRENCY_INR): Money {
  assertSafePaise(amountPaise);
  return { amountPaise, currency };
}

/**
 * Deterministic integer allocation using the largest-remainder method.
 * Guarantees that the returned array sums EXACTLY to `totalPaise`.
 * Essential for order-level discount and GST proration across partial refunds.
 */
export function allocateByLargestRemainder(
  totalPaise: number,
  weights: readonly number[],
): number[] {
  assertSafePaise(totalPaise, "totalPaise");
  if (weights.length === 0) {
    if (totalPaise !== 0) {
      throw new RangeError("Cannot allocate non-zero total across zero weights");
    }
    return [];
  }

  for (const w of weights) {
    if (!Number.isSafeInteger(w) || w < 0) {
      throw new RangeError(`Weights must be non-negative safe integers, received: ${w}`);
    }
  }

  const weightSum = weights.reduce((acc, w) => acc + w, 0);
  if (weightSum === 0) {
    if (totalPaise !== 0) {
      throw new RangeError("Cannot allocate non-zero total when all weights are zero");
    }
    return weights.map(() => 0);
  }

  const sign = totalPaise < 0 ? -1 : 1;
  const absTotal = Math.abs(totalPaise);

  // Use BigInt intermediates so products never overflow Number.MAX_SAFE_INTEGER
  const totalBig = BigInt(absTotal);
  const sumBig = BigInt(weightSum);

  const items = weights.map((w, index) => {
    const numerator = totalBig * BigInt(w);
    const floor = Number(numerator / sumBig);
    const remainder = numerator % sumBig;
    return { index, floor, remainder };
  });

  const floorSum = items.reduce((acc, item) => acc + item.floor, 0);
  let leftover = absTotal - floorSum;

  const sortedByRemainder = [...items].sort((a, b) => {
    if (b.remainder !== a.remainder) {
      return b.remainder > a.remainder ? 1 : -1;
    }
    return a.index - b.index;
  });

  const allocated = items.map((item) => item.floor);
  for (let i = 0; i < sortedByRemainder.length && leftover > 0; i++) {
    const target = sortedByRemainder[i];
    if (target) {
      allocated[target.index] = (allocated[target.index] ?? 0) + 1;
      leftover -= 1;
    }
  }

  return allocated.map((value) => (value === 0 ? 0 : value * sign));
}

export * from "./catalog.js";
