import type {
  CreateSizeGuideBody,
  SizeGuideDto,
  SizeGuideMeasurementInput,
  UpdateSizeGuideBody,
} from "@aura/contracts";
import type { Prisma } from "@aura/db";
import { generateUuidV7 } from "@aura/utils";
import { AppError } from "../../errors/app-error.js";
import { type AdminAuditContext, isPrismaUniqueViolation } from "../admin/admin-helpers.js";
import { recordAudit } from "../audit/audit.service.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import {
  createSizeGuideTx,
  findSizeGuideByIdTx,
  listSizeGuideRows,
  replaceSizeGuideMeasurementsTx,
  toSizeGuideDto,
  updateSizeGuideTx,
} from "./size-guides.repository.js";

function assertUniqueSizeLabels(measurements: readonly SizeGuideMeasurementInput[]): void {
  const seen = new Set<string>();
  for (const m of measurements) {
    const key = m.sizeLabel.trim().toLowerCase();
    if (seen.has(key)) {
      throw new AppError({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: `Duplicate sizeLabel in measurements: ${m.sizeLabel}`,
      });
    }
    seen.add(key);
  }
}

export async function listSizeGuides(deps: StaffServiceDeps): Promise<SizeGuideDto[]> {
  const rows = await listSizeGuideRows(deps.prisma);
  return rows.map(toSizeGuideDto);
}

export async function createSizeGuide(
  deps: StaffServiceDeps,
  body: CreateSizeGuideBody,
  audit: AdminAuditContext,
): Promise<SizeGuideDto> {
  assertUniqueSizeLabels(body.measurements);
  const id = generateUuidV7();

  try {
    return await deps.prisma.$transaction(async (tx) => {
      const row = await createSizeGuideTx(tx, {
        id,
        name: body.name,
        unit: body.unit,
        notes: body.notes ?? null,
        garmentType: body.garmentType,
        measurements: {
          createMany: {
            data: body.measurements.map((m) => ({
              id: generateUuidV7(),
              sizeLabel: m.sizeLabel,
              chestIn: m.chestIn ?? null,
              shoulderIn: m.shoulderIn ?? null,
              lengthIn: m.lengthIn ?? null,
              waistIn: m.waistIn ?? null,
              hipIn: m.hipIn ?? null,
              inseamIn: m.inseamIn ?? null,
              sortOrder: m.sortOrder,
            })),
          },
        },
      });

      const dto = toSizeGuideDto(row);
      await recordAudit(tx, {
        actorStaffId: audit.actorStaffId,
        action: "size_guide.created",
        entityType: "size_guide",
        entityId: row.id,
        after: dto,
        ipHash: audit.ipHash,
        requestId: audit.requestId,
      });

      return dto;
    });
  } catch (err) {
    if (isPrismaUniqueViolation(err)) {
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: "A size guide with that name already exists.",
      });
    }
    throw err;
  }
}

export async function updateSizeGuide(
  deps: StaffServiceDeps,
  id: string,
  body: UpdateSizeGuideBody,
  audit: AdminAuditContext,
): Promise<SizeGuideDto> {
  if (body.measurements !== undefined) {
    assertUniqueSizeLabels(body.measurements);
  }

  try {
    return await deps.prisma.$transaction(async (tx) => {
      const existing = await findSizeGuideByIdTx(tx, id);
      if (!existing) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Size guide not found.",
        });
      }

      if (body.measurements !== undefined) {
        await replaceSizeGuideMeasurementsTx(
          tx,
          id,
          body.measurements.map((m) => ({
            id: generateUuidV7(),
            sizeGuideId: id,
            sizeLabel: m.sizeLabel,
            chestIn: m.chestIn ?? null,
            shoulderIn: m.shoulderIn ?? null,
            lengthIn: m.lengthIn ?? null,
            waistIn: m.waistIn ?? null,
            hipIn: m.hipIn ?? null,
            inseamIn: m.inseamIn ?? null,
            sortOrder: m.sortOrder,
          })),
        );
      }

      const data: Prisma.SizeGuideUncheckedUpdateInput = {};
      if (body.name !== undefined) data.name = body.name;
      if (body.unit !== undefined) data.unit = body.unit;
      if (body.notes !== undefined) data.notes = body.notes;
      if (body.garmentType !== undefined) data.garmentType = body.garmentType;

      const row = await updateSizeGuideTx(tx, id, data);
      const beforeDto = toSizeGuideDto(existing);
      const afterDto = toSizeGuideDto(row);

      await recordAudit(tx, {
        actorStaffId: audit.actorStaffId,
        action: "size_guide.updated",
        entityType: "size_guide",
        entityId: row.id,
        before: beforeDto,
        after: afterDto,
        ipHash: audit.ipHash,
        requestId: audit.requestId,
      });

      return afterDto;
    });
  } catch (err) {
    if (isPrismaUniqueViolation(err)) {
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: "A size guide with that name already exists.",
      });
    }
    throw err;
  }
}
