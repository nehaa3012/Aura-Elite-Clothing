import type { Redis } from "@aura/queue";

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
}

export interface RateLimiter {
  consume(key: string, limit: number, windowSec: number): Promise<RateLimitResult>;
}

const CONSUME_SCRIPT = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local pttl = redis.call("PTTL", KEYS[1])
return { current, pttl }
`;

export function createRateLimiter(redis: Redis): RateLimiter {
  return {
    async consume(key: string, limit: number, windowSec: number): Promise<RateLimitResult> {
      const windowMs = windowSec * 1000;
      const result = (await redis.eval(CONSUME_SCRIPT, 1, key, String(windowMs))) as [
        number,
        number,
      ];
      const current = Number(result[0] ?? 0);
      const pttlMs = Number(result[1] ?? windowMs);
      const retryAfterSec = Math.max(1, Math.ceil(pttlMs / 1000));
      return {
        allowed: current <= limit,
        retryAfterSec,
      };
    },
  };
}
