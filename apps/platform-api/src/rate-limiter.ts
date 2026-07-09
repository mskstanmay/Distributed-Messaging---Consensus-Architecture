import { createClient } from "redis";
import { RateLimitError, RateLimiter } from "@hcs-mesh/core";

export class RedisRateLimiter implements RateLimiter {
  constructor(private readonly client: ReturnType<typeof createClient>) {}

  async check(subject: string, limit: number, windowSeconds: number): Promise<void> {
    const key = `rate:${subject}:${windowSeconds}`;
    const count = await this.client.incr(key);
    if (count === 1) {
      await this.client.expire(key, windowSeconds);
    }

    if (count > limit) {
      throw new RateLimitError();
    }
  }

  async readiness() {
    try {
      const pong = await this.client.ping();
      return {
        name: "rate-limiter",
        ok: pong === "PONG",
        detail: pong === "PONG" ? "redis rate limiter ready" : "redis ping failed",
      };
    } catch (error) {
      return {
        name: "rate-limiter",
        ok: false,
        detail: (error as Error).message,
      };
    }
  }
}
