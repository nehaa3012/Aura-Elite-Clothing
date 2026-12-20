import { randomBytes } from "node:crypto";
import { createStaffBodySchema } from "@aura/contracts";
import { generateUuidV7 } from "@aura/utils";
import { AppError } from "../../errors/app-error.js";
import { recordAudit } from "../audit/audit.service.js";
import type { AuthDeps } from "../auth/auth-deps.js";
import { buildFrontendAuthUrl, enqueueAuthEmail } from "../auth/auth-email.js";
import type { StaffAuth } from "../auth/staff-auth.js";

const INVITE_TTL_MS = 24 * 60 * 60 * 1000;

export interface StaffServiceDeps extends AuthDeps {
  staffAuth: StaffAuth;
}

export async function createStaffMember(
  deps: StaffServiceDeps,
  input: {
    email: string;
    name: string;
    actorStaffId: string | null;
    ipHash?: string | null;
    requestId?: string | null;
  },
): Promise<{ id: string }> {
  const parsed = createStaffBodySchema.parse({
    email: input.email.trim().toLowerCase(),
    name: input.name,
  });
  const email = parsed.email.trim().toLowerCase();
  const name = parsed.name;
  const staffId = generateUuidV7();

  try {
    await deps.prisma.$transaction(async (tx) => {
      const existing = await tx.staffUser.findUnique({ where: { email }, select: { id: true } });
      if (existing) {
        throw new AppError({
          statusCode: 409,
          code: "CONFLICT",
          message: "A staff member with that email already exists.",
        });
      }

      await tx.staffUser.create({
        data: {
          id: staffId,
          email,
          name,
          emailVerified: true,
          status: "ACTIVE",
          twoFactorEnabled: false,
        },
      });

      await recordAudit(tx, {
        actorStaffId: input.actorStaffId,
        action: "staff.created",
        entityType: "staff_user",
        entityId: staffId,
        after: { id: staffId, email, name, status: "ACTIVE", twoFactorEnabled: false },
        ipHash: input.ipHash,
        requestId: input.requestId,
      });
    });
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: unknown }).code === "P2002"
    ) {
      throw new AppError({
        statusCode: 409,
        code: "CONFLICT",
        message: "A staff member with that email already exists.",
      });
    }
    throw err;
  }

  const token = randomBytes(32).toString("base64url");
  const authCtx = await deps.staffAuth.$context;
  await authCtx.internalAdapter.createVerificationValue({
    identifier: `reset-password:${token}`,
    value: staffId,
    expiresAt: new Date(Date.now() + INVITE_TTL_MS),
  });

  const url = buildFrontendAuthUrl(deps.env.ADMIN_URL, "/reset-password", token);
  await enqueueAuthEmail(
    deps,
    {
      type: "staff.set-password",
      to: email,
      name,
      url,
    },
    staffId,
  );

  return { id: staffId };
}

export async function resetStaffMfa(
  deps: AuthDeps,
  input: {
    staffId: string;
    actorStaffId: string | null;
    ipHash?: string | null;
    requestId?: string | null;
  },
): Promise<void> {
  await deps.prisma.$transaction(async (tx) => {
    const target = await tx.staffUser.findUnique({
      where: { id: input.staffId },
      select: { id: true, email: true, name: true, twoFactorEnabled: true },
    });
    if (!target) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Staff member not found.",
      });
    }

    await tx.staffTwoFactor.deleteMany({ where: { userId: target.id } });
    await tx.staffSession.deleteMany({ where: { userId: target.id } });
    await tx.staffVerification.deleteMany({ where: { value: target.id } });
    await tx.staffUser.update({
      where: { id: target.id },
      data: { twoFactorEnabled: false },
    });

    await recordAudit(tx, {
      actorStaffId: input.actorStaffId,
      action: "staff.mfa_reset",
      entityType: "staff_user",
      entityId: target.id,
      before: { twoFactorEnabled: target.twoFactorEnabled },
      after: { twoFactorEnabled: false },
      ipHash: input.ipHash,
      requestId: input.requestId,
    });

    await enqueueAuthEmail(
      deps,
      {
        type: "staff.mfa-reset",
        to: target.email,
        name: target.name,
      },
      target.id,
      tx,
    );
  });
}
