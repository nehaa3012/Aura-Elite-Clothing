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

export function lockOperationalStaffIdsOrdered(tx: Prisma.TransactionClient) {
  return tx.$queryRaw<Array<{ id: string }>>`
    SELECT su.id
    FROM staff_users su
    WHERE su.status = 'ACTIVE'
      AND su.two_factor_enabled = true
      AND EXISTS (
        SELECT 1
        FROM staff_accounts sa
        WHERE sa.user_id = su.id
          AND sa.provider_id = 'credential'
          AND sa.password IS NOT NULL
      )
    ORDER BY su.id ASC
    FOR UPDATE OF su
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
