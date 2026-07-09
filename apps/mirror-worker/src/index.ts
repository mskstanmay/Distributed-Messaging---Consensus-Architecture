import { createBaseApp } from "@hcs-mesh/http-api";
import { MirrorService } from "@hcs-mesh/core";
import { MockHederaProvider } from "@hcs-mesh/hedera-mock";
import { InMemoryPlatformRepository } from "@hcs-mesh/persistence-memory";
import { createPostgresPool, PostgresPlatformRepository } from "@hcs-mesh/persistence-postgres";

async function main(): Promise<void> {
  const port = Number(process.env.PORT ?? 4201);
  const pollIntervalMs = Number(process.env.MIRROR_POLL_INTERVAL_MS ?? "1500");
  const postgresUrl = process.env.POSTGRES_URL;
  const repository = postgresUrl
    ? new PostgresPlatformRepository(
        createPostgresPool({
          connectionString: postgresUrl,
          applicationName: "hcs-mesh-mirror-worker",
        }),
      )
    : new InMemoryPlatformRepository();
  const provider = new MockHederaProvider(repository);
  const mirrorService = new MirrorService(repository, provider);

  const { app, metrics } = await createBaseApp({
    serviceName: "mirror-worker",
    serviceVersion: process.env.SERVICE_VERSION ?? "0.1.0",
    port,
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
    ],
  });

  app.get("/mirror/status", async () => repository.getMirrorState());

  setInterval(async () => {
    try {
      const result = await mirrorService.poll();
      metrics.setGauge("mirror_last_sequence", result.lastMirroredSequence);
      metrics.incrementCounter("mirror_poll_cycles_total");
      if (result.mirrored > 0) {
        metrics.incrementCounter("mirror_events_total", result.mirrored);
      }
    } catch (error) {
      app.log.error(error);
    }
  }, pollIntervalMs);

  await app.listen({ host: "0.0.0.0", port });
}

void main();
