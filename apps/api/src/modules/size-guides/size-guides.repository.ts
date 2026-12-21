import type { SizeGuideDto } from "@aura/contracts";
import type { Prisma, PrismaClient, SizeUnit } from "@aura/db";

const SIZE_GUIDE_SELECT = {
  id: true,
  name: true,
  unit: true,
  notes: true,
  garmentType: true,
  createdAt: true,
  updatedAt: true,
  measurements: {
    select: {
      id: true,
      sizeGuideId: true,
      sizeLabel: true,
      chestIn: true,
      shoulderIn: true,
      lengthIn: true,
      waistIn: true,
      hipIn: true,
      inseamIn: true,
      sortOrder: true,
    },
    orderBy: [{ sortOrder: "asc" }, { sizeLabel: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.SizeGuideSelect;

type DecimalLike = { toNumber(): number } | number | string | null;

export type SizeGuideRow = {
  id: string;
  name: string;
  unit: SizeUnit;
  notes: string | null;
  garmentType: string;
  createdAt: Date;
  updatedAt: Date;
  measurements: Array<{
    id: string;
    sizeGuideId: string;
    sizeLabel: string;
    chestIn: DecimalLike;
    shoulderIn: DecimalLike;
    lengthIn: DecimalLike;
    waistIn: DecimalLike;
    hipIn: DecimalLike;
    inseamIn: DecimalLike;
    sortOrder: number;
  }>;
};

function toNullableNumber(value: DecimalLike): number | null {
  if (value === null) return null;
  if (typeof value === "number") return value;
  if (typeof value === "string") return Number(value);
  return value.toNumber();
}

export function toSizeGuideDto(row: SizeGuideRow): SizeGuideDto {
  return {
    id: row.id,
    name: row.name,
    unit: row.unit,
    notes: row.notes,
    garmentType: row.garmentType,
    measurements: row.measurements.map((m) => ({
      id: m.id,
      sizeGuideId: m.sizeGuideId,
      sizeLabel: m.sizeLabel,
      chestIn: toNullableNumber(m.chestIn),
      shoulderIn: toNullableNumber(m.shoulderIn),
      lengthIn: toNullableNumber(m.lengthIn),
      waistIn: toNullableNumber(m.waistIn),
      hipIn: toNullableNumber(m.hipIn),
      inseamIn: toNullableNumber(m.inseamIn),
      sortOrder: m.sortOrder,
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function listSizeGuideRows(prisma: PrismaClient): Promise<SizeGuideRow[]> {
  return prisma.sizeGuide.findMany({
    select: SIZE_GUIDE_SELECT,
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
}

export function findSizeGuideByIdTx(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<SizeGuideRow | null> {
  return tx.sizeGuide.findUnique({
    where: { id },
    select: SIZE_GUIDE_SELECT,
  });
}

export function createSizeGuideTx(
  tx: Prisma.TransactionClient,
  data: Prisma.SizeGuideUncheckedCreateInput,
): Promise<SizeGuideRow> {
  return tx.sizeGuide.create({
    data,
    select: SIZE_GUIDE_SELECT,
  });
}

export async function replaceSizeGuideMeasurementsTx(
  tx: Prisma.TransactionClient,
  sizeGuideId: string,
  measurements: Prisma.SizeGuideMeasurementCreateManyInput[],
): Promise<void> {
  await tx.sizeGuideMeasurement.deleteMany({ where: { sizeGuideId } });
  await tx.sizeGuideMeasurement.createMany({ data: measurements });
}

export function updateSizeGuideTx(
  tx: Prisma.TransactionClient,
  id: string,
  data: Prisma.SizeGuideUncheckedUpdateInput,
): Promise<SizeGuideRow> {
  return tx.sizeGuide.update({
    where: { id },
    data,
    select: SIZE_GUIDE_SELECT,
  });
}
