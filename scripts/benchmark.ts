import { performance } from "node:perf_hooks";

async function main(): Promise<void> {
  const baseUrl = process.env.BENCHMARK_BASE_URL ?? "http://localhost:4111";
  const topicId = process.env.BENCHMARK_TOPIC_ID ?? "benchmark-orders";
  const messageCount = Number(process.env.BENCHMARK_MESSAGES ?? "50");

  const tokenResponse = await fetch(`${baseUrl}/v1/auth/token`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({
      subject: "benchmark",
      scopes: ["admin:read", "topics:read", "topics:write", "messages:read", "messages:write"],
    }),
  });
  const token = ((await tokenResponse.json()) as { accessToken: string }).accessToken;
  const headers = {
    "content-type": "application/json",
    authorization: `Bearer ${token}`,
  };

  await fetch(`${baseUrl}/v1/topics`, {
    method: "POST",
    headers,
    body: JSON.stringify({ name: topicId }),
  });

  const publishStartedAt = performance.now();
  for (let index = 0; index < messageCount; index += 1) {
    await fetch(`${baseUrl}/v1/topics/${topicId}/messages`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        publisherId: "benchmark-publisher",
        idempotencyKey: `benchmark-${index}`,
        payload: { index },
      }),
    });
  }
  const publishDurationMs = performance.now() - publishStartedAt;

  const replayStartedAt = performance.now();
  await fetch(`${baseUrl}/v1/topics/${topicId}/messages?afterSequence=0&limit=${messageCount}`, {
    headers: {
      authorization: `Bearer ${token}`,
    },
  });
  const replayDurationMs = performance.now() - replayStartedAt;

  console.log(
    JSON.stringify(
      {
        topicId,
        messageCount,
        publishDurationMs,
        replayDurationMs,
        publishThroughputPerSecond: messageCount / (publishDurationMs / 1000),
      },
      null,
      2,
    ),
  );
}

void main();
