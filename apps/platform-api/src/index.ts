import { createClient } from "redis";
import { PlatformService } from "@hcs-mesh/core";
import { MockHederaProvider } from "@hcs-mesh/hedera-mock";
import { createPlatformApiApp } from "@hcs-mesh/http-api";
import { InMemoryPlatformRepository, MemoryWindowRateLimiter } from "@hcs-mesh/persistence-memory";
import { createPostgresPool, PostgresPlatformRepository } from "@hcs-mesh/persistence-postgres";
import { RedisRateLimiter } from "./rate-limiter";

async function main(): Promise<void> {
  const port = Number(process.env.PORT ?? 4111);
  const serviceVersion = process.env.SERVICE_VERSION ?? "0.1.0";
  const postgresUrl = process.env.POSTGRES_URL;
  const redisUrl = process.env.REDIS_URL;
  const allowInsecureTokenIssuance = (process.env.ALLOW_INSECURE_TOKEN_ISSUANCE ?? "false") === "true";

  const repository = postgresUrl
    ? new PostgresPlatformRepository(
        createPostgresPool({
          connectionString: postgresUrl,
          applicationName: "hcs-mesh-platform-api",
        }),
      )
    : new InMemoryPlatformRepository();

  const provider = new MockHederaProvider(repository);

  const redisClient = redisUrl ? createClient({ url: redisUrl }) : null;
  if (redisClient) {
    await redisClient.connect();
  }

  const rateLimiter = redisClient ? new RedisRateLimiter(redisClient) : new MemoryWindowRateLimiter();

  const platformService = new PlatformService({
    repository,
    provider,
    rateLimiter,
    jwtSecret: process.env.JWT_SECRET ?? "change-me-for-production",
    maxPayloadBytes: Number(process.env.MAX_PAYLOAD_BYTES ?? "262144"),
    publishLimitPerMinute: Number(process.env.MAX_PUBLISHES_PER_MINUTE ?? "600"),
  });

  const { app } = await createPlatformApiApp({
    serviceName: "platform-api",
    serviceVersion,
    port,
    platformService,
    allowInsecureTokenIssuance,
    dependencyChecks: [
      {
        name: "postgres",
        check: async () => {
          try {
            await repository.ping();
            return {
              ok: true,
              detail: postgresUrl ? "postgres repository ready" : "in-memory repository ready",
            };
          } catch (error) {
            return {
              ok: false,
              detail: (error as Error).message,
            };
          }
        },
      },
      {
        name: "hedera-provider",
        check: () => provider.readiness(),
      },
      {
        name: "rate-limiter",
        check: () => rateLimiter.readiness(),
      },
    ],
  });

  await app.listen({ host: "0.0.0.0", port });
}

void main();
