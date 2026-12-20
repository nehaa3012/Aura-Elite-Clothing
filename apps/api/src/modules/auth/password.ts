import { hash, verify } from "@node-rs/argon2";

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;

export const ARGON2_OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export function verifyPassword(params: { hash: string; password: string }): Promise<boolean> {
  return verify(params.hash, params.password);
}

export const passwordConfig = {
  hash: hashPassword,
  verify: verifyPassword,
};
