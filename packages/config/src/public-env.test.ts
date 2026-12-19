import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
import { readRootPublicEnv } from "./public-env.js";

it("exposes only NEXT_PUBLIC_ values and never server secrets", () => {
  const dir = mkdtempSync(join(tmpdir(), "aura-env-"));
  try {
    const file = join(dir, ".env");
    writeFileSync(file, "NEXT_PUBLIC_TEST_ONLY=visible\nAUTH_SECRET=hidden\n");
    expect(readRootPublicEnv(pathToFileURL(file))).toEqual({ NEXT_PUBLIC_TEST_ONLY: "visible" });
    expect(readRootPublicEnv(pathToFileURL(join(dir, "missing")))).toEqual({});
  } finally {
    rmSync(dir, { recursive: true });
  }
});
