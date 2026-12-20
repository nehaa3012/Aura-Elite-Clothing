import { config as loadDotenv } from "dotenv";
import { prepareTestDatabase } from "@aura/db/testing";

export function withRedisDb(redisUrl: string, dbIndex: number): string {
  const url = new URL(redisUrl);
  url.pathname = `/${dbIndex}`;
  return url.toString();
}

export default async function globalSetup(): Promise<void> {
  loadDotenv({ path: new URL("../../../.env", import.meta.url) });

  const baseDbUrl =
    process.env["DATABASE_URL"] ??
    "postgresql://aura:aura_local_dev@localhost:5432/aura_elite?schema=public";
  const baseRedisUrl = process.env["REDIS_URL"] ?? "redis://localhost:6379";

  const testDbUrl = await prepareTestDatabase(baseDbUrl, "aura_elite_api_test");
  process.env["TEST_DATABASE_URL"] = testDbUrl;
  process.env["TEST_REDIS_URL"] = withRedisDb(baseRedisUrl, 15);
}
