import {
  AdminSnapshotDto,
  AuthTokenRequest,
  AuthTokenResponse,
  AuthVerifyRequest,
  AuthVerifyResponse,
  CheckpointDto,
  CreateSubscriptionRequest,
  CreateTopicRequest,
  ErrorEnvelope,
  MessageListResponse,
  PublishMessageRequest,
  PublishMessageResponse,
  SubscriptionDto,
  TopicDto,
  TopicListResponse,
} from "@hcs-mesh/contracts";

export const errorEnvelopeSchema = {
  type: "object",
  required: ["code", "message", "requestId"],
  properties: {
    code: { type: "string" },
    message: { type: "string" },
    details: {},
    requestId: { type: "string" },
  },
} satisfies Record<string, unknown>;

export const authTokenBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["subject"],
  properties: {
    subject: { type: "string", minLength: 1 },
    roles: { type: "array", items: { type: "string" } },
    scopes: { type: "array", items: { type: "string" } },
    ttlSeconds: { type: "number", minimum: 60 },
  },
} satisfies Record<string, unknown>;

export const authTokenResponseSchema = {
  type: "object",
  required: ["accessToken", "tokenType", "expiresIn", "subject", "roles", "scopes"],
  properties: {
    accessToken: { type: "string" },
    tokenType: { type: "string", enum: ["Bearer"] },
    expiresIn: { type: "number" },
    subject: { type: "string" },
    roles: { type: "array", items: { type: "string" } },
    scopes: { type: "array", items: { type: "string" } },
  },
} satisfies Record<string, unknown>;

export const authVerifyBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["token"],
  properties: {
    token: { type: "string", minLength: 1 },
  },
} satisfies Record<string, unknown>;

export const authVerifyResponseSchema = {
  type: "object",
  required: ["valid"],
  properties: {
    valid: { type: "boolean" },
    payload: {
      type: "object",
      properties: {
        sub: { type: "string" },
        roles: { type: "array", items: { type: "string" } },
        scopes: { type: "array", items: { type: "string" } },
        jti: { type: "string" },
        iat: { type: "number" },
        exp: { type: "number" },
      },
    },
  },
} satisfies Record<string, unknown>;

export const topicSchema = {
  type: "object",
  required: ["id", "name", "memo", "partitions", "retentionHours", "acl", "createdAt", "updatedAt", "status"],
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    memo: { type: "string" },
    partitions: { type: "number" },
    retentionHours: { type: "number" },
    acl: {
      type: "object",
      required: ["publishers", "subscribers"],
      properties: {
        publishers: { type: "array", items: { type: "string" } },
        subscribers: { type: "array", items: { type: "string" } },
      },
    },
    createdAt: { type: "string" },
    updatedAt: { type: "string" },
    status: { type: "string", enum: ["ACTIVE", "PAUSED"] },
  },
} satisfies Record<string, unknown>;

export const topicListResponseSchema = {
  type: "object",
  required: ["items", "total"],
  properties: {
    items: { type: "array", items: topicSchema },
    total: { type: "number" },
  },
} satisfies Record<string, unknown>;

export const createTopicBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["name"],
  properties: {
    name: { type: "string", minLength: 1 },
    memo: { type: "string" },
    partitions: { type: "number", minimum: 1 },
    retentionHours: { type: "number", minimum: 1 },
    acl: topicSchema.properties.acl,
  },
} satisfies Record<string, unknown>;

export const publishMessageBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["publisherId", "payload"],
  properties: {
    publisherId: { type: "string", minLength: 1 },
    payload: {},
    idempotencyKey: { type: "string" },
    metadata: {
      type: "object",
      additionalProperties: { type: "string" },
    },
    partitionKey: { type: "string" },
    orderingKey: { type: "string" },
  },
} satisfies Record<string, unknown>;

export const messageSchema = {
  type: "object",
  required: [
    "messageId",
    "topicId",
    "publisherId",
    "payload",
    "metadata",
    "partitionKey",
    "orderingKey",
    "integrityHash",
    "topicMemo",
    "transactionId",
    "sequenceNumber",
    "topicSequenceNumber",
    "consensusTimestamp",
    "status"
  ],
  properties: {
    messageId: { type: "string" },
    topicId: { type: "string" },
    publisherId: { type: "string" },
    payload: {},
    metadata: {
      type: "object",
      additionalProperties: { type: "string" },
    },
    partitionKey: { type: "string" },
    orderingKey: { type: "string" },
    idempotencyKey: { type: "string" },
    integrityHash: { type: "string" },
    topicMemo: { type: "string" },
    transactionId: { type: "string" },
    sequenceNumber: { type: "number" },
    topicSequenceNumber: { type: "number" },
    consensusTimestamp: { type: "string" },
    mirroredAt: { type: "string" },
    status: { type: "string", enum: ["FINAL", "MIRRORED"] },
  },
} satisfies Record<string, unknown>;

export const publishMessageResponseSchema = {
  type: "object",
  required: ["accepted", "deliverySemantics", "message"],
  properties: {
    accepted: { type: "boolean" },
    deliverySemantics: { type: "string", enum: ["AT_LEAST_ONCE_WITH_IDEMPOTENCY"] },
    message: messageSchema,
  },
} satisfies Record<string, unknown>;

export const messageListResponseSchema = {
  type: "object",
  required: ["topicId", "items", "total", "nextAfterSequence"],
  properties: {
    topicId: { type: "string" },
    items: { type: "array", items: messageSchema },
    total: { type: "number" },
    nextAfterSequence: { type: ["number", "null"] },
  },
} satisfies Record<string, unknown>;

export const createSubscriptionBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["topicId", "consumerGroup"],
  properties: {
    topicId: { type: "string", minLength: 1 },
    consumerGroup: { type: "string", minLength: 1 },
  },
} satisfies Record<string, unknown>;

export const subscriptionSchema = {
  type: "object",
  required: ["id", "topicId", "consumerGroup", "protocol", "createdAt"],
  properties: {
    id: { type: "string" },
    topicId: { type: "string" },
    consumerGroup: { type: "string" },
    protocol: { type: "string", enum: ["SSE"] },
    createdAt: { type: "string" },
  },
} satisfies Record<string, unknown>;

export const checkpointSchema = {
  type: "object",
  required: ["consumerGroup", "topicId", "sequenceNumber", "consensusTimestamp", "updatedAt"],
  properties: {
    consumerGroup: { type: "string" },
    topicId: { type: "string" },
    sequenceNumber: { type: "number" },
    consensusTimestamp: { type: ["string", "null"] },
    updatedAt: { type: "string" },
  },
} satisfies Record<string, unknown>;

export const adminSnapshotSchema = {
  type: "object",
  required: ["generatedAt", "topics", "latestMessage", "mirror", "health"],
  properties: {
    generatedAt: { type: "string" },
    topics: { type: "array", items: topicSchema },
    latestMessage: {
      type: "object",
      required: ["totalMessages", "latestSequence"],
      properties: {
        totalMessages: { type: "number" },
        latestSequence: { type: "number" },
      },
    },
    mirror: {
      type: "object",
      required: ["mode", "lastMirroredSequence", "lag", "mirroredEvents", "lastPollAt"],
      properties: {
        mode: { type: "string", enum: ["mock", "testnet", "mainnet"] },
        lastMirroredSequence: { type: "number" },
        lag: { type: "number" },
        mirroredEvents: { type: "number" },
        lastPollAt: { type: ["string", "null"] },
      },
    },
    health: {
      type: "array",
      items: {
        type: "object",
        required: ["name", "ok", "detail"],
        properties: {
          name: { type: "string" },
          ok: { type: "boolean" },
          detail: { type: "string" },
        },
      },
    },
  },
} satisfies Record<string, unknown>;

export type SchemaBindings = {
  authToken: AuthTokenRequest;
  authTokenResponse: AuthTokenResponse;
  authVerify: AuthVerifyRequest;
  authVerifyResponse: AuthVerifyResponse;
  createTopic: CreateTopicRequest;
  topic: TopicDto;
  topicList: TopicListResponse;
  publishMessage: PublishMessageRequest;
  publishMessageResponse: PublishMessageResponse;
  messageList: MessageListResponse;
  createSubscription: CreateSubscriptionRequest;
  subscription: SubscriptionDto;
  checkpoint: CheckpointDto;
  adminSnapshot: AdminSnapshotDto;
  error: ErrorEnvelope;
};
