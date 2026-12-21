import type {
  AttributeDisplayType,
  AttributeDto,
  AttributeValueDto,
  CreateAttributeBody,
  CreateAttributeValueBody,
} from "@aura/contracts";
import type { Prisma } from "@aura/db";
import { generateUuidV7 } from "@aura/utils";
import { AppError } from "../../errors/app-error.js";
import { type AdminAuditContext, isPrismaUniqueViolation } from "../admin/admin-helpers.js";
import { recordAudit } from "../audit/audit.service.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import {
  createAttributeTx,
  createAttributeValueTx,
  findAttributeByIdTx,
  listAttributeRows,
  toAttributeDto,
  toAttributeValueDto,
  updateAttributeTx,
} from "./attributes.repository.js";

export interface UpdateAttributeInput {
  code?: string;
  name?: string;
  displayType?: AttributeDisplayType;
  isVariantAxis?: boolean;
  sortOrder?: number;
}

export async function listAttributes(deps: StaffServiceDeps): Promise<AttributeDto[]> {
  const rows = await listAttributeRows(deps.prisma);
  return rows.map(toAttributeDto);
}

export async function createAttribute(
  deps: StaffServiceDeps,
  body: CreateAttributeBody,
  audit: AdminAuditContext,
): Promise<AttributeDto> {
  const id = generateUuidV7();

  try {
    return await deps.prisma.$transaction(async (tx) => {
      const row = await createAttributeTx(tx, {
        id,
        code: body.code,
        name: body.name,
        displayType: body.displayType,
        isVariantAxis: body.isVariantAxis,
        sortOrder: body.sortOrder,
      });

      const dto = toAttributeDto(row);
      await recordAudit(tx, {
        actorStaffId: audit.actorStaffId,
        action: "attribute.created",
        entityType: "attribute",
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
        message: "An attribute with that code already exists.",
      });
    }
    throw err;
  }
}

export async function updateAttribute(
  deps: StaffServiceDeps,
  id: string,
  body: UpdateAttributeInput,
  audit: AdminAuditContext,
): Promise<AttributeDto> {
  try {
    return await deps.prisma.$transaction(async (tx) => {
      const existing = await findAttributeByIdTx(tx, id);
      if (!existing) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Attribute not found.",
        });
      }

      const data: Prisma.AttributeUncheckedUpdateInput = {};
      if (body.code !== undefined) data.code = body.code;
      if (body.name !== undefined) data.name = body.name;
      if (body.displayType !== undefined) data.displayType = body.displayType;
      if (body.isVariantAxis !== undefined) data.isVariantAxis = body.isVariantAxis;
      if (body.sortOrder !== undefined) data.sortOrder = body.sortOrder;

      const row = await updateAttributeTx(tx, id, data);
      const beforeDto = toAttributeDto(existing);
      const afterDto = toAttributeDto(row);

      await recordAudit(tx, {
        actorStaffId: audit.actorStaffId,
        action: "attribute.updated",
        entityType: "attribute",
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
        message: "An attribute with that code already exists.",
      });
    }
    throw err;
  }
}

export async function createAttributeValue(
  deps: StaffServiceDeps,
  attributeId: string,
  body: CreateAttributeValueBody,
  audit: AdminAuditContext,
): Promise<AttributeValueDto> {
  const id = generateUuidV7();

  try {
    return await deps.prisma.$transaction(async (tx) => {
      const attribute = await findAttributeByIdTx(tx, attributeId);
      if (!attribute) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Attribute not found.",
        });
      }

      const row = await createAttributeValueTx(tx, {
        id,
        attributeId,
        code: body.code,
        label: body.label,
        swatchHex: body.swatchHex ?? null,
        sortOrder: body.sortOrder,
      });

      const dto = toAttributeValueDto(row);
      await recordAudit(tx, {
        actorStaffId: audit.actorStaffId,
        action: "attribute_value.created",
        entityType: "attribute_value",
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
        message: "An attribute value with that code already exists for this attribute.",
      });
    }
    throw err;
  }
}
