import type { AttributeDto, AttributeValueDto } from "@aura/contracts";
import type { AttributeDisplayType, Prisma, PrismaClient } from "@aura/db";

const ATTRIBUTE_VALUE_SELECT = {
  id: true,
  attributeId: true,
  code: true,
  label: true,
  swatchHex: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
} as const;

const ATTRIBUTE_SELECT = {
  id: true,
  code: true,
  name: true,
  displayType: true,
  isVariantAxis: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
  values: {
    select: ATTRIBUTE_VALUE_SELECT,
    orderBy: [{ sortOrder: "asc" }, { label: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.AttributeSelect;

export type AttributeValueRow = {
  id: string;
  attributeId: string;
  code: string;
  label: string;
  swatchHex: string | null;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
};

export type AttributeRow = {
  id: string;
  code: string;
  name: string;
  displayType: AttributeDisplayType;
  isVariantAxis: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
  values: AttributeValueRow[];
};

export function toAttributeValueDto(row: AttributeValueRow): AttributeValueDto {
  return {
    id: row.id,
    attributeId: row.attributeId,
    code: row.code,
    label: row.label,
    swatchHex: row.swatchHex,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toAttributeDto(row: AttributeRow): AttributeDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    displayType: row.displayType,
    isVariantAxis: row.isVariantAxis,
    sortOrder: row.sortOrder,
    values: row.values.map(toAttributeValueDto),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function listAttributeRows(prisma: PrismaClient): Promise<AttributeRow[]> {
  return prisma.attribute.findMany({
    select: ATTRIBUTE_SELECT,
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
  });
}

export function findAttributeByIdTx(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<AttributeRow | null> {
  return tx.attribute.findUnique({
    where: { id },
    select: ATTRIBUTE_SELECT,
  });
}

export function createAttributeTx(
  tx: Prisma.TransactionClient,
  data: Prisma.AttributeUncheckedCreateInput,
): Promise<AttributeRow> {
  return tx.attribute.create({
    data,
    select: ATTRIBUTE_SELECT,
  });
}

export function updateAttributeTx(
  tx: Prisma.TransactionClient,
  id: string,
  data: Prisma.AttributeUncheckedUpdateInput,
): Promise<AttributeRow> {
  return tx.attribute.update({
    where: { id },
    data,
    select: ATTRIBUTE_SELECT,
  });
}

export function createAttributeValueTx(
  tx: Prisma.TransactionClient,
  data: Prisma.AttributeValueUncheckedCreateInput,
): Promise<AttributeValueRow> {
  return tx.attributeValue.create({
    data,
    select: ATTRIBUTE_VALUE_SELECT,
  });
}
