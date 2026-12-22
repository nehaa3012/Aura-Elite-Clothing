import type { Prisma } from "@aura/db";
import { generateUuidV7 } from "@aura/utils";

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|backupCodes?|otpCode|mfaCode|verificationCode/i;

export interface AuditEntry {
  actorStaffId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ipHash?: string | null;
  requestId?: string | null;
}

export function sanitizeAuditData(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditData(item) ?? null) as Prisma.InputJsonArray;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "object") {
    const out: Record<string, Prisma.InputJsonValue> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) continue;
      const sanitized = sanitizeAuditData(v);
      if (sanitized !== undefined) {
        out[k] = sanitized;
      } else if (v === null) {
        out[k] = null as unknown as Prisma.InputJsonValue;
      }
    }
    return out;
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  return String(value);
}

export async function recordAudit(tx: Prisma.TransactionClient, entry: AuditEntry): Promise<void> {
  const beforeJson = sanitizeAuditData(entry.before);
  const afterJson = sanitizeAuditData(entry.after);

  await tx.auditLog.create({
    data: {
      id: generateUuidV7(),
      actorStaffId: entry.actorStaffId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      ...(beforeJson !== undefined ? { beforeJson } : {}),
      ...(afterJson !== undefined ? { afterJson } : {}),
      ipHash: entry.ipHash ?? null,
      requestId: entry.requestId ?? null,
    },
  });
}
