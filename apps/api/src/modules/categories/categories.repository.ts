import type { CategoryDto } from "@aura/contracts";
import type { Prisma, PrismaClient } from "@aura/db";

const CATEGORY_SELECT = {
  id: true,
  parentId: true,
  name: true,
  slug: true,
  description: true,
  imageUrl: true,
  defaultHsnCode: true,
  sortOrder: true,
  isActive: true,
  seoTitle: true,
  seoDescription: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type CategoryRow = {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  defaultHsnCode: string | null;
  sortOrder: number;
  isActive: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export function toCategoryDto(row: CategoryRow): CategoryDto {
  return {
    id: row.id,
    parentId: row.parentId,
    name: row.name,
    slug: row.slug,
    description: row.description,
    imageUrl: row.imageUrl,
    defaultHsnCode: row.defaultHsnCode,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function listCategoryRows(prisma: PrismaClient): Promise<CategoryRow[]> {
  return prisma.category.findMany({
    select: CATEGORY_SELECT,
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
  });
}

export function findCategoryByIdTx(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<CategoryRow | null> {
  return tx.category.findUnique({
    where: { id },
    select: CATEGORY_SELECT,
  });
}

export function findCategoryParentIdTx(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<{ id: string; parentId: string | null } | null> {
  return tx.category.findUnique({
    where: { id },
    select: { id: true, parentId: true },
  });
}

export function createCategoryTx(
  tx: Prisma.TransactionClient,
  data: Prisma.CategoryUncheckedCreateInput,
): Promise<CategoryRow> {
  return tx.category.create({
    data,
    select: CATEGORY_SELECT,
  });
}

export function updateCategoryTx(
  tx: Prisma.TransactionClient,
  id: string,
  data: Prisma.CategoryUncheckedUpdateInput,
): Promise<CategoryRow> {
  return tx.category.update({
    where: { id },
    data,
    select: CATEGORY_SELECT,
  });
}
