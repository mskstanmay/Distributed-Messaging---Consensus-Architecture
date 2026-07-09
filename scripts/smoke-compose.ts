async function waitForApi(baseUrl: string): Promise<void> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/health/ready`);
      if (response.ok) {
        return;
      }
    } catch {}

    await new Promise((resolve) => setTimeout(resolve, 2000));
  }

  throw new Error("platform-api did not become ready in time");
}

async function main(): Promise<void> {
  const baseUrl = process.env.SMOKE_BASE_URL ?? "http://localhost:4111";
  await waitForApi(baseUrl);

  const tokenResponse = await fetch(`${baseUrl}/v1/auth/token`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({
      subject: "ci-smoke",
      scopes: ["admin:read", "topics:read", "topics:write", "messages:read", "messages:write"],
    }),
  });
  if (!tokenResponse.ok) {
    throw new Error(`token issue failed with ${tokenResponse.status}`);
  }

  const tokenPayload = (await tokenResponse.json()) as { accessToken: string };
  const headers = {
    "content-type": "application/json",
    authorization: `Bearer ${tokenPayload.accessToken}`,
  };

  await fetch(`${baseUrl}/v1/topics`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      name: "smoke-orders",
      acl: {
        publishers: ["checkout"],
        subscribers: ["smoke-consumer"],
      },
    }),
  }).then(async (response) => {
    if (!response.ok) {
      throw new Error(`topic create failed with ${response.status}`);
    }
  });

  await fetch(`${baseUrl}/v1/topics/smoke-orders/messages`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      publisherId: "checkout",
      idempotencyKey: "smoke-1",
      payload: {
        orderId: "1",
        status: "CREATED",
      },
    }),
  }).then(async (response) => {
    if (!response.ok) {
      throw new Error(`publish failed with ${response.status}`);
    }
  });

  await fetch(`${baseUrl}/v1/topics/smoke-orders/messages?afterSequence=0&consumerGroup=smoke-consumer`, {
    headers: {
      authorization: `Bearer ${tokenPayload.accessToken}`,
    },
  }).then(async (response) => {
    if (!response.ok) {
      throw new Error(`replay failed with ${response.status}`);
    }
  });

  console.log("Compose smoke test passed.");
}

void main();
