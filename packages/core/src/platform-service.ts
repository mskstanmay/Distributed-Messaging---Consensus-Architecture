import { createHash, randomUUID } from "node:crypto";
import {
  AdminSnapshotDto,
  CheckpointDto,
  CreateSubscriptionRequest,
  CreateTopicRequest,
  MessageListResponse,
  PublishMessageRequest,
  PublishMessageResponse,
  TopicListResponse,
} from "@hcs-mesh/contracts";
import { HederaProvider } from "@hcs-mesh/hedera-port";
import { issueToken, signToken, verifyToken } from "./auth";
import { AuditLogEntry, Checkpoint, TokenClaims } from "./domain";
import { ConflictError, NotFoundError, ValidationError } from "./errors";
import { toAdminSnapshotDto, toAuthTokenResponse, toCheckpointDto, toMessageDto, toSubscriptionDto, toTokenClaimsDto, toTopicDto } from "./mappers";
import { PlatformRepository, RateLimiter } from "./ports";

export interface PlatformServiceOptions {
  repository: PlatformRepository;
  provider: HederaProvider;
  rateLimiter: RateLimiter;
  jwtSecret: string;
  maxPayloadBytes: number;
  publishLimitPerMinute: number;
}

function normalizeScopeName(name: string): string {
  return name.trim();
}

function slugifyTopicName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
}

function createAuditEntry(actor: string, action: string, resourceType: string, resourceId: string, details: object): AuditLogEntry {
  return {
    id: randomUUID(),
    actor,
    action,
    resourceType,
    resourceId,
    detailsJson: JSON.stringify(details),
    createdAt: new Date().toISOString(),
  };
}

export class PlatformService {
  constructor(private readonly options: PlatformServiceOptions) {}

  issueToken(request: { subject?: string; roles?: string[]; scopes?: string[]; ttlSeconds?: number }) {
    if (!request.subject) {
      throw new ValidationError("subject is required");
    }

    const claims = issueToken({
      subject: request.subject,
      roles: request.roles?.map(normalizeScopeName),
      scopes: request.scopes?.map(normalizeScopeName),
      ttlSeconds: request.ttlSeconds,
    });

    return toAuthTokenResponse(signToken(claims, this.options.jwtSecret), claims);
  }

  verifyToken(token?: string) {
    if (!token) {
      throw new ValidationError("token is required");
    }

    const claims = verifyToken(token, this.options.jwtSecret);
    return {
      valid: true,
      payload: toTokenClaimsDto(claims),
    };
  }

  decodeBearerToken(token: string): TokenClaims {
    return verifyToken(token, this.options.jwtSecret);
  }

  async listTopics(): Promise<TopicListResponse> {
    const items = await this.options.repository.listTopics();
    return {
      items: items.map(toTopicDto),
      total: items.length,
    };
  }

  async getTopic(topicId: string) {
    const topic = await this.options.repository.getTopic(topicId);
    if (!topic) {
      throw new NotFoundError(`Topic '${topicId}' was not found.`);
    }

    return toTopicDto(topic);
  }

  async createTopic(request: CreateTopicRequest, actor: string) {
    if (!request.name?.trim()) {
      throw new ValidationError("name is required");
    }

    const id = slugifyTopicName(request.name);
    if (!id) {
      throw new ValidationError("name must contain alphanumeric characters");
    }

    const existing = await this.options.repository.getTopic(id);
    if (existing) {
      throw new ConflictError(`Topic '${id}' already exists.`);
    }

    const createdAt = new Date().toISOString();
    const topic = await this.options.repository.createTopic({
      id,
      name: request.name.trim(),
      memo: request.memo?.trim() || `Ordered event stream for ${request.name.trim()}`,
      partitions: Math.max(1, request.partitions ?? 1),
      retentionHours: Math.max(1, request.retentionHours ?? 24),
      acl: request.acl ?? {
        publishers: ["*"],
        subscribers: ["*"],
      },
      createdAt,
      updatedAt: createdAt,
    });

    await this.options.repository.appendAuditLog(
      createAuditEntry(actor, "topic.create", "topic", topic.id, {
        partitions: topic.partitions,
        retentionHours: topic.retentionHours,
      }),
    );

    return toTopicDto(topic);
  }

  async publishMessage(topicId: string, request: PublishMessageRequest, actor: string): Promise<PublishMessageResponse> {
    if (!request.publisherId?.trim()) {
      throw new ValidationError("publisherId is required");
    }

    if (request.payload === undefined) {
      throw new ValidationError("payload is required");
    }

    const topic = await this.options.repository.getTopic(topicId);
    if (!topic) {
      throw new NotFoundError(`Topic '${topicId}' was not found.`);
    }

    if (!topic.acl.publishers.includes("*") && !topic.acl.publishers.includes(request.publisherId)) {
      throw new ValidationError(`publisher '${request.publisherId}' is not allowed on topic '${topicId}'`);
    }

    const payloadJson = JSON.stringify(request.payload);
    const payloadBytes = Buffer.byteLength(payloadJson);
    if (payloadBytes > this.options.maxPayloadBytes) {
      throw new ValidationError(`payload exceeds ${this.options.maxPayloadBytes} bytes`, { payloadBytes });
    }

    await this.options.rateLimiter.check(request.publisherId, this.options.publishLimitPerMinute, 60);

    if (request.idempotencyKey) {
      const existing = await this.options.repository.findMessageByIdempotencyKey(topicId, request.idempotencyKey);
      if (existing) {
        return {
          accepted: true,
          deliverySemantics: "AT_LEAST_ONCE_WITH_IDEMPOTENCY",
          message: toMessageDto(existing),
        };
      }
    }

    const messageId = randomUUID();
    const partitionKey = request.partitionKey?.trim() || "default";
    const orderingKey = request.orderingKey?.trim() || request.publisherId.trim();
    const integrityHash = createHash("sha256").update(payloadJson).digest("hex");

    const consensus = await this.options.provider.publishMessage({
      messageId,
      topicId,
      topicMemo: topic.memo,
      publisherId: request.publisherId.trim(),
      partitionKey,
      orderingKey,
      integrityHash,
      publishedAt: new Date().toISOString(),
    });

    const stored = await this.options.repository.insertMessage({
      messageId,
      topicId,
      publisherId: request.publisherId.trim(),
      payloadJson,
      metadata: request.metadata ?? {},
      partitionKey,
      orderingKey,
      idempotencyKey: request.idempotencyKey,
      integrityHash,
      topicMemo: consensus.topicMemo,
      transactionId: consensus.transactionId,
      sequenceNumber: consensus.sequenceNumber,
      topicSequenceNumber: consensus.topicSequenceNumber,
      consensusTimestamp: consensus.consensusTimestamp,
    });

    await this.options.repository.appendAuditLog(
      createAuditEntry(actor, "message.publish", "message", stored.messageId, {
        topicId,
        publisherId: stored.publisherId,
        sequenceNumber: stored.sequenceNumber,
      }),
    );

    return {
      accepted: true,
      deliverySemantics: "AT_LEAST_ONCE_WITH_IDEMPOTENCY",
      message: toMessageDto(stored),
    };
  }

  async listMessages(
    topicId: string,
    query: { afterSequence?: number; afterConsensusTimestamp?: string; limit?: number; consumerGroup?: string },
  ): Promise<MessageListResponse> {
    const topic = await this.options.repository.getTopic(topicId);
    if (!topic) {
      throw new NotFoundError(`Topic '${topicId}' was not found.`);
    }

    const items = await this.options.repository.listMessages({
      topicId,
      afterSequence: query.afterSequence,
      afterConsensusTimestamp: query.afterConsensusTimestamp,
      limit: Math.min(Math.max(1, query.limit ?? 100), 500),
    });

    if (query.consumerGroup && items.length > 0) {
      const last = items.at(-1)!;
      const checkpoint: Checkpoint = {
        consumerGroup: query.consumerGroup,
        topicId,
        sequenceNumber: last.sequenceNumber,
        consensusTimestamp: last.consensusTimestamp,
        updatedAt: new Date().toISOString(),
      };
      await this.options.repository.upsertCheckpoint(checkpoint);
    }

    return {
      topicId,
      items: items.map(toMessageDto),
      total: items.length,
      nextAfterSequence: items.at(-1)?.sequenceNumber ?? null,
    };
  }

  async createSubscription(request: CreateSubscriptionRequest, actor: string) {
    if (!request.topicId?.trim() || !request.consumerGroup?.trim()) {
      throw new ValidationError("topicId and consumerGroup are required");
    }

    const topic = await this.options.repository.getTopic(request.topicId);
    if (!topic) {
      throw new NotFoundError(`Topic '${request.topicId}' was not found.`);
    }

    if (!topic.acl.subscribers.includes("*") && !topic.acl.subscribers.includes(request.consumerGroup)) {
      throw new ValidationError(`consumerGroup '${request.consumerGroup}' is not allowed on topic '${request.topicId}'`);
    }

    const subscription = await this.options.repository.createSubscription(
      request.topicId,
      request.consumerGroup,
      new Date().toISOString(),
    );

    await this.options.repository.appendAuditLog(
      createAuditEntry(actor, "subscription.create", "subscription", subscription.id, {
        topicId: request.topicId,
        consumerGroup: request.consumerGroup,
      }),
    );

    return toSubscriptionDto(subscription);
  }

  async getCheckpoint(consumerGroup: string, topicId: string): Promise<CheckpointDto> {
    const checkpoint =
      (await this.options.repository.getCheckpoint(consumerGroup, topicId)) ??
      ({
        consumerGroup,
        topicId,
        sequenceNumber: 0,
        consensusTimestamp: null,
        updatedAt: new Date().toISOString(),
      } satisfies Checkpoint);

    return toCheckpointDto(checkpoint);
  }

  async getAdminSnapshot(): Promise<AdminSnapshotDto> {
    const [topics, totalMessages, latestSequence, mirror, providerHealth, rateLimiterHealth, repositoryHealth] = await Promise.all([
      this.options.repository.listTopics(),
      this.options.repository.countMessages(),
      this.options.repository.latestSequence(),
      this.options.repository.getMirrorState(),
      this.options.provider.readiness(),
      this.options.rateLimiter.readiness(),
      this.options.repository
        .ping()
        .then(() => ({
          name: "repository",
          ok: true,
          detail: "durable repository ready",
        }))
        .catch((error: Error) => ({
          name: "repository",
          ok: false,
          detail: error.message,
        })),
    ]);

    return toAdminSnapshotDto({
      topics,
      totalMessages,
      latestSequence,
      mirror,
      health: [repositoryHealth, providerHealth, rateLimiterHealth],
    });
  }
}
