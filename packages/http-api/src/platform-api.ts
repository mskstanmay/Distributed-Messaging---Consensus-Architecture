import { FastifyRequest } from "fastify";
import { JsonValue, PublishMessageRequest } from "@hcs-mesh/contracts";
import { PlatformService } from "@hcs-mesh/core";
import { createBaseApp, DependencyCheck, extractBearerToken } from "./base-app";
import { MetricsStore } from "./metrics";
import {
  adminSnapshotSchema,
  authTokenBodySchema,
  authTokenResponseSchema,
  authVerifyBodySchema,
  authVerifyResponseSchema,
  checkpointSchema,
  createSubscriptionBodySchema,
  createTopicBodySchema,
  errorEnvelopeSchema,
  messageListResponseSchema,
  publishMessageBodySchema,
  publishMessageResponseSchema,
  subscriptionSchema,
  topicListResponseSchema,
  topicSchema,
} from "./schemas";
import { AuthorizationError } from "@hcs-mesh/core";

function authorize(service: PlatformService, scopes: string[]) {
  return async (request: FastifyRequest) => {
    const token = extractBearerToken(request.headers.authorization);
    const claims = service.decodeBearerToken(token);
    const missing = scopes.filter((scope) => !claims.scopes.includes(scope));
    if (missing.length > 0) {
      throw new AuthorizationError(`Missing required scope(s): ${missing.join(", ")}`);
    }

    request.user = claims;
  };
}

export interface PlatformApiOptions {
  serviceName: string;
  serviceVersion: string;
  port: number;
  dependencyChecks: DependencyCheck[];
  platformService: PlatformService;
  allowInsecureTokenIssuance: boolean;
}

export async function createPlatformApiApp(options: PlatformApiOptions) {
  const { app, metrics } = await createBaseApp({
    serviceName: options.serviceName,
    serviceVersion: options.serviceVersion,
    port: options.port,
    dependencyChecks: options.dependencyChecks,
  });

  registerPlatformRoutes(app, metrics, options.platformService, options.allowInsecureTokenIssuance);

  return { app, metrics };
}

function registerPlatformRoutes(
  app: Awaited<ReturnType<typeof createBaseApp>>["app"],
  metrics: MetricsStore,
  service: PlatformService,
  allowInsecureTokenIssuance: boolean,
) {
  app.post<{ Body: { subject?: string; roles?: string[]; scopes?: string[]; ttlSeconds?: number } }>(
    "/v1/auth/token",
    {
      schema: {
        tags: ["auth"],
        body: authTokenBodySchema,
        response: {
          200: authTokenResponseSchema,
          400: errorEnvelopeSchema,
          403: errorEnvelopeSchema,
        },
      },
    },
    async (request) => {
      if (!allowInsecureTokenIssuance) {
        throw new AuthorizationError("Token issuance is disabled. Configure an external identity provider or enable local bootstrap mode.");
      }

      return service.issueToken(request.body);
    },
  );

  app.post<{ Body: { token?: string } }>(
    "/v1/auth/verify",
    {
      schema: {
        tags: ["auth"],
        body: authVerifyBodySchema,
        response: {
          200: authVerifyResponseSchema,
          400: errorEnvelopeSchema,
          401: errorEnvelopeSchema,
        },
      },
    },
    async (request) => service.verifyToken(request.body.token),
  );

  app.get(
    "/v1/topics",
    {
      schema: {
        tags: ["topics"],
        response: {
          200: topicListResponseSchema,
          401: errorEnvelopeSchema,
          403: errorEnvelopeSchema,
        },
      },
      preHandler: authorize(service, ["topics:read"]),
    },
    async () => service.listTopics(),
  );

  app.post<{ Body: { name: string; memo?: string; partitions?: number; retentionHours?: number; acl?: { publishers: string[]; subscribers: string[] } } }>(
    "/v1/topics",
    {
      schema: {
        tags: ["topics"],
        body: createTopicBodySchema,
        response: {
          200: topicSchema,
          400: errorEnvelopeSchema,
          401: errorEnvelopeSchema,
          403: errorEnvelopeSchema,
          409: errorEnvelopeSchema,
        },
      },
      preHandler: authorize(service, ["topics:write"]),
    },
    async (request) => service.createTopic(request.body, request.user?.sub ?? "system"),
  );

  app.get<{ Params: { topicId: string } }>(
    "/v1/topics/:topicId",
    {
      schema: {
        tags: ["topics"],
        response: {
          200: topicSchema,
          401: errorEnvelopeSchema,
          403: errorEnvelopeSchema,
          404: errorEnvelopeSchema,
        },
      },
      preHandler: authorize(service, ["topics:read"]),
    },
    async (request) => service.getTopic(request.params.topicId),
  );

  app.post<{ Params: { topicId: string }; Body: { publisherId: string; payload: unknown; idempotencyKey?: string; metadata?: Record<string, string>; partitionKey?: string; orderingKey?: string } }>(
    "/v1/topics/:topicId/messages",
    {
      schema: {
        tags: ["messages"],
        body: publishMessageBodySchema,
        response: {
          200: publishMessageResponseSchema,
          400: errorEnvelopeSchema,
          401: errorEnvelopeSchema,
          403: errorEnvelopeSchema,
          404: errorEnvelopeSchema,
        },
      },
      preHandler: authorize(service, ["messages:write"]),
    },
    async (request) => {
      metrics.incrementCounter("published_messages_total");
      return service.publishMessage(
        request.params.topicId,
        request.body as PublishMessageRequest & { payload: JsonValue },
        request.user?.sub ?? "system",
      );
    },
  );

  app.get<{ Params: { topicId: string }; Querystring: { afterSequence?: number; afterConsensusTimestamp?: string; limit?: number; consumerGroup?: string } }>(
    "/v1/topics/:topicId/messages",
    {
      schema: {
        tags: ["messages"],
        response: {
          200: messageListResponseSchema,
          401: errorEnvelopeSchema,
          403: errorEnvelopeSchema,
          404: errorEnvelopeSchema,
        },
      },
      preHandler: authorize(service, ["messages:read"]),
    },
    async (request) =>
      service.listMessages(request.params.topicId, {
        afterSequence: request.query.afterSequence,
        afterConsensusTimestamp: request.query.afterConsensusTimestamp,
        limit: request.query.limit,
        consumerGroup: request.query.consumerGroup,
      }),
  );

  app.post<{ Body: { topicId: string; consumerGroup: string } }>(
    "/v1/subscriptions",
    {
      schema: {
        tags: ["subscriptions"],
        body: createSubscriptionBodySchema,
        response: {
          200: subscriptionSchema,
          400: errorEnvelopeSchema,
          401: errorEnvelopeSchema,
          403: errorEnvelopeSchema,
          404: errorEnvelopeSchema,
        },
      },
      preHandler: authorize(service, ["messages:read"]),
    },
    async (request) => service.createSubscription(request.body, request.user?.sub ?? "system"),
  );

  app.get<{ Params: { consumerGroup: string; topicId: string } }>(
    "/v1/subscriptions/:consumerGroup/checkpoints/:topicId",
    {
      schema: {
        tags: ["subscriptions"],
        response: {
          200: checkpointSchema,
          401: errorEnvelopeSchema,
          403: errorEnvelopeSchema,
        },
      },
      preHandler: authorize(service, ["messages:read"]),
    },
    async (request) => service.getCheckpoint(request.params.consumerGroup, request.params.topicId),
  );

  app.get<{ Params: { topicId: string }; Querystring: { afterSequence?: number } }>(
    "/v1/topics/:topicId/stream",
    {
      schema: {
        tags: ["messages"],
        response: {
          401: errorEnvelopeSchema,
          403: errorEnvelopeSchema,
        },
      },
      preHandler: authorize(service, ["messages:read"]),
    },
    async (request, reply) => {
      const topicId = request.params.topicId;
      let cursor = request.query.afterSequence ?? 0;
      reply.raw.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });

      const interval = setInterval(async () => {
        try {
          const response = await service.listMessages(topicId, {
            afterSequence: cursor,
            limit: 25,
          });
          for (const item of response.items) {
            reply.raw.write(`data: ${JSON.stringify(item)}\n\n`);
            cursor = item.sequenceNumber;
          }
        } catch (error) {
          reply.raw.write(`event: error\ndata: ${JSON.stringify({ message: (error as Error).message })}\n\n`);
        }
      }, 1000);

      request.raw.on("close", () => {
        clearInterval(interval);
      });

      metrics.incrementCounter("sse_connections_total");
      return reply.hijack();
    },
  );

  app.get(
    "/v1/admin/snapshot",
    {
      schema: {
        tags: ["admin"],
        response: {
          200: adminSnapshotSchema,
          401: errorEnvelopeSchema,
          403: errorEnvelopeSchema,
        },
      },
      preHandler: authorize(service, ["admin:read"]),
    },
    async () => service.getAdminSnapshot(),
  );
}
