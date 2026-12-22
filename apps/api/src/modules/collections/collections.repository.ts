import type { CollectionDto } from "@aura/contracts";
import type { Prisma, PrismaClient } from "@aura/db";

const COLLECTION_SELECT = {
  id: true,
  name: true,
  slug: true,
  description: true,
  bannerUrl: true,
  startsAt: true,
  endsAt: true,
  isActive: true,
  seoTitle: true,
  seoDescription: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type CollectionRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  bannerUrl: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  isActive: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export function toCollectionDto(row: CollectionRow): CollectionDto {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    bannerUrl: row.bannerUrl,
    startsAt: row.startsAt ? row.startsAt.toISOString() : null,
    endsAt: row.endsAt ? row.endsAt.toISOString() : null,
    isActive: row.isActive,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function listCollectionRows(prisma: PrismaClient): Promise<CollectionRow[]> {
  return prisma.collection.findMany({
    select: COLLECTION_SELECT,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
}

export function findCollectionByIdTx(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<CollectionRow | null> {
  return tx.collection.findUnique({
    where: { id },
    select: COLLECTION_SELECT,
  });
}

export function createCollectionTx(
  tx: Prisma.TransactionClient,
  data: Prisma.CollectionUncheckedCreateInput,
): Promise<CollectionRow> {
  return tx.collection.create({
    data,
    select: COLLECTION_SELECT,
  });
}

export function updateCollectionTx(
  tx: Prisma.TransactionClient,
  id: string,
  data: Prisma.CollectionUncheckedUpdateInput,
): Promise<CollectionRow> {
  return tx.collection.update({
    where: { id },
    data,
    select: COLLECTION_SELECT,
  });
}
