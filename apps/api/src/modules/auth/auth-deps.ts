import type { ApiEnv } from "@aura/config";
import type { PrismaClient } from "@aura/db";
import type { Logger } from "@aura/logger";
import type { Redis } from "@aura/queue";

export interface AuthDeps {
  env: ApiEnv;
  prisma: PrismaClient;
  redis: Redis;
  logger: Logger;
}
