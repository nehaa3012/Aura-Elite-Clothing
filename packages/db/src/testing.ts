import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import pg from "pg";
import type { PrismaClient } from "./generated/prisma/client.js";

const SAFE_DB_NAME_PATTERN = /^[a-z0-9_]+_test$/;
const DB_PACKAGE_DIR = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const PRISMA_CLI_ENTRY = require.resolve("prisma/build/index.js");

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

export function swapDatabaseName(baseUrl: string, name: string): string {
  if (!SAFE_DB_NAME_PATTERN.test(name)) {
    throw new Error(`Test database name "${name}" must match ${SAFE_DB_NAME_PATTERN.source}`);
  }
  const url = new URL(baseUrl);
  url.pathname = `/${name}`;
  return url.toString();
}

export async function prepareTestDatabase(baseUrl: string, name: string): Promise<string> {
  const testUrl = swapDatabaseName(baseUrl, name);
  const adminUrl = new URL(baseUrl);
  adminUrl.pathname = "/postgres";

  const client = new pg.Client({ connectionString: adminUrl.toString() });
  await client.connect();
  try {
    const existing = await client.query<{ exists: boolean }>(
      "SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = $1) AS exists",
      [name],
    );
    if (!existing.rows[0]?.exists) {
      await client.query(`CREATE DATABASE ${quoteIdentifier(name)}`);
    }
  } finally {
    await client.end();
  }

  execFileSync(process.execPath, [PRISMA_CLI_ENTRY, "migrate", "deploy"], {
    cwd: DB_PACKAGE_DIR,
    env: {
      ...process.env,
      DATABASE_URL: testUrl,
    },
    stdio: "pipe",
  });

  return testUrl;
}

/**
 * Truncates every table in the public schema (except `_prisma_migrations`).
 * Uses TRUNCATE ... CASCADE so append-only row triggers (e.g. `audit_logs`) do not block resets.
 * Refuses to run unless the connected database name ends in `_test`.
 */
export async function truncateAll(prisma: PrismaClient): Promise<void> {
  const dbRows = await prisma.$queryRaw<Array<{ current_database: string }>>`
    SELECT current_database()
  `;
  const dbName = dbRows[0]?.current_database ?? "";
  if (!dbName.endsWith("_test")) {
    throw new Error(`Refusing to truncate non-test database "${dbName}"`);
  }

  await prisma.$executeRaw`
    DO $$
    DECLARE
      stmt text;
    BEGIN
      IF current_database() NOT LIKE '%\_test' ESCAPE '\' THEN
        RAISE EXCEPTION 'Refusing to truncate non-test database %', current_database();
      END IF;
      SELECT 'TRUNCATE TABLE ' || string_agg(format('%I.%I', schemaname, tablename), ', ') || ' RESTART IDENTITY CASCADE'
        INTO stmt
      FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations';
      IF stmt IS NOT NULL THEN
        EXECUTE stmt;
      END IF;
    END $$;
  `;
}
