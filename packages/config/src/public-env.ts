import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const PUBLIC_PREFIX = "NEXT_PUBLIC_";
const ROOT_ENV_FILE = new URL("../../../.env", import.meta.url);

/**
 * Returns only NEXT_PUBLIC_* values from the repository root .env, for use in next.config.ts.
 * Server secrets in the same file are never handed to the frontends. Real env vars win.
 */
export function readRootPublicEnv(envFile: URL = ROOT_ENV_FILE): Record<string, string> {
  if (!existsSync(envFile)) return {};

  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(parseEnv(readFileSync(envFile, "utf8")))) {
    if (key.startsWith(PUBLIC_PREFIX) && value !== undefined) {
      result[key] = process.env[key] ?? value;
    }
  }
  return result;
}
