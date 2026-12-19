import { hash, verify } from "@node-rs/argon2";
import { expect, it } from "vitest";

// Proves the native Argon2id binding loads on this Node version and OS, ahead of Phase 2 auth.
it("hashes and verifies with Argon2id at the parameters in docs/SECURITY.md", async () => {
  const digest = await hash("correct horse", { memoryCost: 19456, timeCost: 2, parallelism: 1 });
  expect(digest).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  expect(await verify(digest, "correct horse")).toBe(true);
  expect(await verify(digest, "wrong horse")).toBe(false);
});
