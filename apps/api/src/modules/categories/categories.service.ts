import type { CategoryDto, CreateCategoryBody, UpdateCategoryBody } from "@aura/contracts";
import type { Prisma } from "@aura/db";
import { generateUuidV7 } from "@aura/utils";
import { AppError } from "../../errors/app-error.js";
import {
  type AdminAuditContext,
  isPrismaUniqueViolation,
  resolveValidatedSlug,
} from "../admin/admin-helpers.js";
import { recordAudit } from "../audit/audit.service.js";
import type { StaffServiceDeps } from "../staff/staff-account.service.js";
import {
  createCategoryTx,
  findCategoryByIdTx,
  findCategoryParentIdTx,
  listCategoryRows,
  toCategoryDto,
  updateCategoryTx,
} from "./categories.repository.js";

const MAX_PARENT_DEPTH = 50;

async function assertValidParentTx(
  tx: Prisma.TransactionClient,
  parentId: string,
  selfId?: string,
): Promise<void> {
  if (selfId && parentId === selfId) {
    throw new AppError({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: "Category cannot be its own parent.",
    });
  }

  let currentId: string | null = parentId;
  let hops = 0;

  while (currentId !== null) {
    if (hops >= MAX_PARENT_DEPTH) {
      throw new AppError({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: "Category hierarchy exceeds maximum allowed depth.",
      });
    }
    const node = await findCategoryParentIdTx(tx, currentId);
    if (!node) {
      if (hops === 0) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Parent category not found.",
        });
      }
      break;
    }
    if (selfId && node.parentId === selfId) {
      throw new AppError({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: "Category hierarchy cannot contain cycles.",
      });
    }
    currentId = node.parentId;
    hops += 1;
  }
}

export async function listCategories(deps: StaffServiceDeps): Promise<CategoryDto[]> {
  const rows = await listCategoryRows(deps.prisma);
  return rows.map(toCategoryDto);
}

export async function createCategory(
  deps: StaffServiceDeps,
  body: CreateCategoryBody,
  audit: AdminAuditContext,
): Promise<CategoryDto> {
  const slug = resolveValidatedSlug(body.slug, body.name, 140);
  const id = generateUuidV7();

  try {
    const created = await deps.prisma.$transaction(async (tx) => {
      if (body.parentId) {
        await assertValidParentTx(tx, body.parentId);
      }

      const row = await createCategoryTx(tx, {
        id,
        parentId: body.parentId ?? null,
        name: body.name,
        slug,
        description: body.description ?? null,
        imageUrl: body.imageUrl ?? null,
        defaultHsnCode: body.defaultHsnCode ?? null,
        sortOrder: body.sortOrder,
        isActive: body.isActive,
        seoTitle: body.seoTitle ?? null,
        seoDescription: body.seoDescription ?? null,
      });

      const dto = toCategoryDto(row);
      await recordAudit(tx, {
        actorStaffId: audit.actorStaffId,
        action: "category.created",
        entityType: "category",
        entityId: row.id,
        after: dto,
        ipHash: audit.ipHash,
        requestId: audit.requestId,
      });

      return dto;
    });

    return created;
  } catch (err) {
    if (isPrismaUniqueViolation(err)) {
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: "A category with that slug already exists.",
      });
    }
    throw err;
  }
}

export async function updateCategory(
  deps: StaffServiceDeps,
  id: string,
  body: UpdateCategoryBody,
  audit: AdminAuditContext,
): Promise<CategoryDto> {
  try {
    const updated = await deps.prisma.$transaction(async (tx) => {
      const existing = await findCategoryByIdTx(tx, id);
      if (!existing) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Category not found.",
        });
      }

      if (body.parentId !== undefined && body.parentId !== null) {
        await assertValidParentTx(tx, body.parentId, id);
      }

      const data: Prisma.CategoryUncheckedUpdateInput = {};
      if (body.parentId !== undefined) data.parentId = body.parentId;
      if (body.name !== undefined) data.name = body.name;
      if (body.slug !== undefined) data.slug = body.slug;
      if (body.description !== undefined) data.description = body.description;
      if (body.imageUrl !== undefined) data.imageUrl = body.imageUrl;
      if (body.defaultHsnCode !== undefined) data.defaultHsnCode = body.defaultHsnCode;
      if (body.sortOrder !== undefined) data.sortOrder = body.sortOrder;
      if (body.isActive !== undefined) data.isActive = body.isActive;
      if (body.seoTitle !== undefined) data.seoTitle = body.seoTitle;
      if (body.seoDescription !== undefined) data.seoDescription = body.seoDescription;

      const row = await updateCategoryTx(tx, id, data);
      const beforeDto = toCategoryDto(existing);
      const afterDto = toCategoryDto(row);

      await recordAudit(tx, {
        actorStaffId: audit.actorStaffId,
        action: "category.updated",
        entityType: "category",
        entityId: row.id,
        before: beforeDto,
        after: afterDto,
        ipHash: audit.ipHash,
        requestId: audit.requestId,
      });

      return afterDto;
    });

    return updated;
  } catch (err) {
    if (isPrismaUniqueViolation(err)) {
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: "A category with that slug already exists.",
      });
    }
    throw err;
  }
}
