import type { AuditLogsPage, AuditLogsQuery } from "@aura/contracts";
import type { PrismaClient } from "@aura/db";

export async function listAuditLogsPage(
  prisma: PrismaClient,
  query: AuditLogsQuery,
): Promise<AuditLogsPage> {
  const where = {
    ...(query.actorId ? { actorStaffId: query.actorId } : {}),
    ...(query.entityType ? { entityType: query.entityType } : {}),
  };

  const rows = await prisma.auditLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > query.limit;
  const page = hasMore ? rows.slice(0, query.limit) : rows;
  const nextCursor = hasMore ? (page.at(-1)?.id ?? null) : null;

  return {
    items: page.map((row) => ({
      id: row.id,
      actorStaffId: row.actorStaffId,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      beforeJson: row.beforeJson,
      afterJson: row.afterJson,
      ipHash: row.ipHash,
      requestId: row.requestId,
      createdAt: row.createdAt.toISOString(),
    })),
    nextCursor,
  };
}
