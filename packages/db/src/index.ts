import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client.js";

export {
  Prisma,
  OutboxStatus,
  StaffStatus,
  SizeUnit,
  ProductStatus,
  AttributeDisplayType,
  MediaAssetType,
  MediaLodTier,
  MediaValidationStatus,
  ProductMediaRole,
  InventoryMovementType,
  InventoryReservationStatus,
  StockBucket,
  ImportJobStatus,
} from "./generated/prisma/client.js";
export type { PrismaClient } from "./generated/prisma/client.js";

export function createPrismaClient(connectionString: string): PrismaClient {
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

export async function pingDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.$queryRaw`SELECT 1`;
}
