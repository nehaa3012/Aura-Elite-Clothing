import { z } from "zod";
import { uuidSchema } from "../common/index.js";

export const staffStatusSchema = z.enum(["ACTIVE", "DISABLED"]);

export const adminMeResponseSchema = z.strictObject({
  id: uuidSchema,
  name: z.string(),
  email: z.email(),
});

export type AdminMeResponse = z.infer<typeof adminMeResponseSchema>;

export const staffSummarySchema = z.strictObject({
  id: uuidSchema,
  name: z.string(),
  email: z.email(),
  status: staffStatusSchema,
  twoFactorEnabled: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type StaffSummary = z.infer<typeof staffSummarySchema>;

export const createStaffBodySchema = z.strictObject({
  email: z.email(),
  name: z.string().trim().min(1).max(120),
});

export type CreateStaffBody = z.infer<typeof createStaffBodySchema>;

export const createStaffResponseSchema = z.strictObject({
  id: uuidSchema,
});

export const updateStaffBodySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(120).optional(),
    status: staffStatusSchema.optional(),
  })
  .refine((data) => data.name !== undefined || data.status !== undefined, {
    message: "At least one field must be provided.",
  });

export type UpdateStaffBody = z.infer<typeof updateStaffBodySchema>;

export const auditLogsQuerySchema = z.strictObject({
  cursor: uuidSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  actorId: uuidSchema.optional(),
  entityType: z.string().trim().min(1).max(80).optional(),
});

export type AuditLogsQuery = z.infer<typeof auditLogsQuerySchema>;

export const auditLogItemSchema = z.strictObject({
  id: uuidSchema,
  actorStaffId: uuidSchema.nullable(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  beforeJson: z.unknown().nullable(),
  afterJson: z.unknown().nullable(),
  ipHash: z.string().nullable(),
  requestId: z.string().nullable(),
  createdAt: z.string(),
});

export const auditLogsPageSchema = z.strictObject({
  items: z.array(auditLogItemSchema),
  nextCursor: uuidSchema.nullable(),
});

export type AuditLogsPage = z.infer<typeof auditLogsPageSchema>;
