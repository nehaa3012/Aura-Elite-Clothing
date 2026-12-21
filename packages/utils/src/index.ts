/**
 * Generates an RFC 9562 UUIDv7 (time-ordered, globally unique).
 * Avoids B-tree index fragmentation on PostgreSQL primary keys while keeping IDs non-enumerable.
 */
export function generateUuidV7(): string {
  // Web Crypto is global in Node and browsers, so this stays free of Node-only imports.
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const timestamp = BigInt(Date.now());

  // 48-bit big-endian Unix timestamp in milliseconds
  bytes[0] = Number((timestamp >> 40n) & 0xffn);
  bytes[1] = Number((timestamp >> 32n) & 0xffn);
  bytes[2] = Number((timestamp >> 24n) & 0xffn);
  bytes[3] = Number((timestamp >> 16n) & 0xffn);
  bytes[4] = Number((timestamp >> 8n) & 0xffn);
  bytes[5] = Number(timestamp & 0xffn);

  // Version 7 (0111xxxx)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  // Variant RFC 4122/9562 (10xxxxxx)
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function invariant(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Invariant violation: ${message}`);
  }
}

export function assertNever(value: never, message = "Unexpected discriminated union value"): never {
  throw new Error(`${message}: ${String(value)}`);
}

/**
 * Formats integer paise for Indian display (e.g., 249900 -> "₹2,499" or "₹2,499.50").
 * Formatting only — never use floating-point output for financial calculations.
 */
export function formatInrFromPaise(paise: number, options?: { showPaise?: boolean }): string {
  const rupees = paise / 100;
  const hasFraction = paise % 100 !== 0;
  const showDecimals = options?.showPaise ?? hasFraction;

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(rupees);
}

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);

/**
 * Converts a PostgreSQL BIGINT (returned as JS bigint by Prisma 7) or number
 * to a safe JavaScript integer, throwing RangeError if precision would be lost.
 */
export function toSafeInteger(value: bigint | number, label = "value"): number {
  if (typeof value === "bigint") {
    if (value > MAX_SAFE_BIGINT || value < MIN_SAFE_BIGINT) {
      throw new RangeError(`${label} exceeds Number.MAX_SAFE_INTEGER: ${value.toString()}`);
    }
    return Number(value);
  }
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} is not a safe integer: ${String(value)}`);
  }
  return value;
}

const CSV_FORMULA_PREFIX_PATTERN = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) by prefixing cells
 * that start with =, +, -, @, tab, or carriage return with a single quote.
 */
export function escapeCsvCell(value: string): string {
  if (CSV_FORMULA_PREFIX_PATTERN.test(value)) {
    return `'${value}`;
  }
  return value;
}
