import type { StaffSummary, UpdateStaffBody } from "@aura/contracts";
import { AppError } from "../../errors/app-error.js";
import { recordAudit } from "../audit/audit.service.js";
import type { StaffServiceDeps } from "./staff-account.service.js";
import {
  findStaffByIdTx,
  listStaffRows,
  lockOperationalStaffIdsOrdered,
  revokeAllStaffAccessTx,
  updateStaffTx,
} from "./staff.repository.js";

function toStaffSummary(row: {
  id: string;
  name: string;
  email: string;
  status: "ACTIVE" | "DISABLED";
  twoFactorEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}): StaffSummary {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    status: row.status,
    twoFactorEnabled: row.twoFactorEnabled,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listStaff(deps: StaffServiceDeps): Promise<StaffSummary[]> {
  const rows = await listStaffRows(deps.prisma);
  return rows.map(toStaffSummary);
}

export async function updateStaffMember(
  deps: StaffServiceDeps,
  input: {
    staffId: string;
    body: UpdateStaffBody;
    actorStaffId: string;
    ipHash?: string | null;
    requestId?: string | null;
  },
): Promise<StaffSummary> {
  const updated = await deps.prisma.$transaction(async (tx) => {
    const operationalIds =
      input.body.status === "DISABLED" ? await lockOperationalStaffIdsOrdered(tx) : [];
    const operationalSet = new Set(operationalIds.map((row) => row.id));

    const existing = await findStaffByIdTx(tx, input.staffId);
    if (!existing) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Staff member not found.",
      });
    }

    if (
      input.body.status === "DISABLED" &&
      existing.status === "ACTIVE" &&
      operationalSet.has(existing.id) &&
      operationalSet.size <= 1
    ) {
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: "Cannot disable the last active admin.",
      });
    }

    const data: { name?: string; status?: "ACTIVE" | "DISABLED" } = {};
    if (input.body.name !== undefined) data.name = input.body.name;
    if (input.body.status !== undefined) data.status = input.body.status;

    const next = await updateStaffTx(tx, input.staffId, data);

    if (input.body.status === "DISABLED") {
      await revokeAllStaffAccessTx(tx, input.staffId);
    }

    await recordAudit(tx, {
      actorStaffId: input.actorStaffId,
      action: input.body.status === "DISABLED" ? "staff.disabled" : "staff.updated",
      entityType: "staff_user",
      entityId: input.staffId,
      before: { name: existing.name, status: existing.status },
      after: { name: next.name, status: next.status },
      ipHash: input.ipHash,
      requestId: input.requestId,
    });

    return next;
  });

  return toStaffSummary(updated);
}
