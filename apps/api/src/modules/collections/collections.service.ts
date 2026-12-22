import type { CollectionDto, CreateCollectionBody, UpdateCollectionBody } from "@aura/contracts";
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
  createCollectionTx,
  findCollectionByIdTx,
  listCollectionRows,
  toCollectionDto,
  updateCollectionTx,
} from "./collections.repository.js";

function assertCollectionWindow(startsAt: Date | null, endsAt: Date | null): void {
  if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime()) {
    throw new AppError({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: "endsAt must be after startsAt.",
    });
  }
}

export async function listCollections(deps: StaffServiceDeps): Promise<CollectionDto[]> {
  const rows = await listCollectionRows(deps.prisma);
  return rows.map(toCollectionDto);
}

export async function createCollection(
  deps: StaffServiceDeps,
  body: CreateCollectionBody,
  audit: AdminAuditContext,
): Promise<CollectionDto> {
  const slug = resolveValidatedSlug(body.slug, body.name, 140);
  const startsAt = body.startsAt ? new Date(body.startsAt) : null;
  const endsAt = body.endsAt ? new Date(body.endsAt) : null;
  assertCollectionWindow(startsAt, endsAt);

  const id = generateUuidV7();

  try {
    return await deps.prisma.$transaction(async (tx) => {
      const row = await createCollectionTx(tx, {
        id,
        name: body.name,
        slug,
        description: body.description ?? null,
        bannerUrl: body.bannerUrl ?? null,
        startsAt,
        endsAt,
        isActive: body.isActive,
        seoTitle: body.seoTitle ?? null,
        seoDescription: body.seoDescription ?? null,
      });

      const dto = toCollectionDto(row);
      await recordAudit(tx, {
        actorStaffId: audit.actorStaffId,
        action: "collection.created",
        entityType: "collection",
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
        message: "A collection with that slug already exists.",
      });
    }
    throw err;
  }
}

export async function updateCollection(
  deps: StaffServiceDeps,
  id: string,
  body: UpdateCollectionBody,
  audit: AdminAuditContext,
): Promise<CollectionDto> {
  try {
    return await deps.prisma.$transaction(async (tx) => {
      const existing = await findCollectionByIdTx(tx, id);
      if (!existing) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Collection not found.",
        });
      }

      const effectiveStartsAt =
        body.startsAt !== undefined
          ? body.startsAt
            ? new Date(body.startsAt)
            : null
          : existing.startsAt;
      const effectiveEndsAt =
        body.endsAt !== undefined ? (body.endsAt ? new Date(body.endsAt) : null) : existing.endsAt;

      assertCollectionWindow(effectiveStartsAt, effectiveEndsAt);

      const data: Prisma.CollectionUncheckedUpdateInput = {};
      if (body.name !== undefined) data.name = body.name;
      if (body.slug !== undefined) data.slug = body.slug;
      if (body.description !== undefined) data.description = body.description;
      if (body.bannerUrl !== undefined) data.bannerUrl = body.bannerUrl;
      if (body.startsAt !== undefined) data.startsAt = effectiveStartsAt;
      if (body.endsAt !== undefined) data.endsAt = effectiveEndsAt;
      if (body.isActive !== undefined) data.isActive = body.isActive;
      if (body.seoTitle !== undefined) data.seoTitle = body.seoTitle;
      if (body.seoDescription !== undefined) data.seoDescription = body.seoDescription;

      const row = await updateCollectionTx(tx, id, data);
      const beforeDto = toCollectionDto(existing);
      const afterDto = toCollectionDto(row);

      await recordAudit(tx, {
        actorStaffId: audit.actorStaffId,
        action: "collection.updated",
        entityType: "collection",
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
        message: "A collection with that slug already exists.",
      });
    }
    throw err;
  }
}
