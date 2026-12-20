import type { Prisma, PrismaClient, StaffStatus } from "@aura/db";

const STAFF_SELECT = {
  id: true,
  name: true,
  email: true,
  status: true,
  twoFactorEnabled: true,
  createdAt: true,
  updatedAt: true,
} as const;

export function listStaffRows(prisma: PrismaClient) {
  return prisma.staffUser.findMany({
    select: STAFF_SELECT,
    orderBy: { createdAt: "asc" },
  });
}

export function findStaffByIdTx(tx: Prisma.TransactionClient, id: string) {
  return tx.staffUser.findUnique({
    where: { id },
    select: STAFF_SELECT,
  });
}

export function lockActiveStaffIdsOrdered(tx: Prisma.TransactionClient) {
  return tx.$queryRaw<Array<{ id: string }>>`
    SELECT id
    FROM staff_users
    WHERE status = 'ACTIVE'
    ORDER BY id ASC
    FOR UPDATE
  `;
}

export function updateStaffTx(
  tx: Prisma.TransactionClient,
  id: string,
  data: { name?: string; status?: StaffStatus },
) {
  return tx.staffUser.update({
    where: { id },
    data,
    select: STAFF_SELECT,
  });
}

export async function revokeAllStaffAccessTx(tx: Prisma.TransactionClient, staffId: string) {
  await tx.staffSession.deleteMany({ where: { userId: staffId } });
  await tx.staffVerification.deleteMany({ where: { value: staffId } });
}
