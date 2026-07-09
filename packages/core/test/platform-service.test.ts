import assert from "node:assert/strict";
import test from "node:test";
import { JsonValue } from "@hcs-mesh/contracts";
import { PlatformService } from "../src/platform-service";
import { PlatformRepository, RateLimiter } from "../src/ports";
import { MockHederaLedger, HederaProvider, HederaConsensusRecord, HederaMirrorEvent } from "@hcs-mesh/hedera-port";
import { AuditLogEntry, Checkpoint, MessageRecord, MirrorState, Subscription, Topic } from "../src/domain";

class TestRepository implements PlatformRepository, MockHederaLedger {
  private readonly topics = new Map<string, Topic>();
  private readonly messages: MessageRecord[] = [];
  private readonly checkpoints = new Map<string, Checkpoint>();
  private mirrorState: MirrorState = {
    mode: "mock",
    lastMirroredSequence: 0,
    lag: 0,
    mirroredEvents: 0,
    lastPollAt: null,
  };

  async ping() {}
  async listTopics() { return Array.from(this.topics.values()); }
  async getTopic(topicId: string) { return this.topics.get(topicId) ?? null; }
  async createTopic(input: { id: string; name: string; memo: string; partitions: number; retentionHours: number; acl: Topic["acl"]; createdAt: string; updatedAt: string; }) {
    const topic: Topic = { ...input, status: "ACTIVE" };
    this.topics.set(topic.id, topic);
    return topic;
  }
  async findMessageByIdempotencyKey(topicId: string, idempotencyKey: string) {
    return this.messages.find((message) => message.topicId === topicId && message.idempotencyKey === idempotencyKey) ?? null;
  }
  async insertMessage(input: { messageId: string; topicId: string; publisherId: string; payloadJson: string; metadata: Record<string, string>; partitionKey: string; orderingKey: string; idempotencyKey?: string; integrityHash: string; topicMemo: string; transactionId: string; sequenceNumber: number; topicSequenceNumber: number; consensusTimestamp: string; }) {
    const message: MessageRecord = { ...input, status: "FINAL" };
    this.messages.push(message);
    return message;
  }
  async listMessages(query: { topicId: string; afterSequence?: number; afterConsensusTimestamp?: string; limit: number; }) {
    return this.messages
      .filter((message) => message.topicId === query.topicId)
      .filter((message) => query.afterSequence === undefined || message.sequenceNumber > query.afterSequence)
      .filter((message) => query.afterConsensusTimestamp === undefined || message.consensusTimestamp > query.afterConsensusTimestamp)
      .slice(0, query.limit);
  }
  async countMessages() { return this.messages.length; }
  async latestSequence() { return this.messages.at(-1)?.sequenceNumber ?? 0; }
  async createSubscription(topicId: string, consumerGroup: string, createdAt: string) {
    return { id: "sub-1", topicId, consumerGroup, protocol: "SSE" as const, createdAt } satisfies Subscription;
  }
  async getCheckpoint(consumerGroup: string, topicId: string) { return this.checkpoints.get(`${consumerGroup}:${topicId}`) ?? null; }
  async upsertCheckpoint(checkpoint: Checkpoint) { this.checkpoints.set(`${checkpoint.consumerGroup}:${checkpoint.topicId}`, checkpoint); return checkpoint; }
  async appendAuditLog(_entry: AuditLogEntry) {}
  async getMirrorState() { return this.mirrorState; }
  async setMirrorState(state: MirrorState) { this.mirrorState = state; }
  async markMirrored(events: HederaMirrorEvent[], mirroredAt: string) {
    for (const event of events) {
      const message = this.messages.find((candidate) => candidate.messageId === event.messageId);
      if (message) {
        message.mirroredAt = mirroredAt;
        message.status = "MIRRORED";
      }
    }
  }
  async allocateConsensusRecord(input: { topicId: string; topicMemo: string; messageId: string; publisherId: string; partitionKey: string; orderingKey: string; integrityHash: string; publishedAt: string; }): Promise<HederaConsensusRecord> {
    const sequenceNumber = this.messages.length + 1;
    const topicSequenceNumber = this.messages.filter((message) => message.topicId === input.topicId).length + 1;
    return {
      transactionId: `0.0.5005-${sequenceNumber}`,
      sequenceNumber,
      topicSequenceNumber,
      consensusTimestamp: new Date().toISOString(),
      topicMemo: input.topicMemo,
    };
  }
  async listMirrorEvents(afterSequence: number, limit: number): Promise<HederaMirrorEvent[]> {
    return this.messages
      .filter((message) => message.sequenceNumber > afterSequence)
      .slice(0, limit)
      .map((message) => ({
        transactionId: message.transactionId,
        sequenceNumber: message.sequenceNumber,
        topicSequenceNumber: message.topicSequenceNumber,
        consensusTimestamp: message.consensusTimestamp,
        topicMemo: message.topicMemo,
        topicId: message.topicId,
        messageId: message.messageId,
        integrityHash: message.integrityHash,
      }));
  }
}

class TestProvider implements HederaProvider {
  readonly mode = "mock" as const;
  constructor(private readonly ledger: MockHederaLedger) {}
  publishMessage(input: { messageId: string; topicId: string; topicMemo: string; publisherId: string; partitionKey: string; orderingKey: string; integrityHash: string; publishedAt: string; }) {
    return this.ledger.allocateConsensusRecord(input);
  }
  fetchMirrorEvents(afterSequence: number, limit: number) { return this.ledger.listMirrorEvents(afterSequence, limit); }
  async readiness() { return { name: "hedera-provider", ok: true, detail: "test provider ready" }; }
}

class TestRateLimiter implements RateLimiter {
  async check() {}
  async readiness() { return { name: "rate-limiter", ok: true, detail: "test limiter ready" }; }
}

function createService() {
  const repository = new TestRepository();
  const provider = new TestProvider(repository);
  const rateLimiter = new TestRateLimiter();
  return new PlatformService({
    repository,
    provider,
    rateLimiter,
    jwtSecret: "secret",
    maxPayloadBytes: 256_000,
    publishLimitPerMinute: 100,
  });
}

test("creates topics and publishes idempotently", async () => {
  const service = createService();
  await service.createTopic({ name: "orders" }, "tester");

  const first = await service.publishMessage(
    "orders",
    {
      publisherId: "checkout",
      payload: { orderId: "123" } as JsonValue,
      idempotencyKey: "order-123",
    },
    "tester",
  );

  const second = await service.publishMessage(
    "orders",
    {
      publisherId: "checkout",
      payload: { orderId: "123" } as JsonValue,
      idempotencyKey: "order-123",
    },
    "tester",
  );

  assert.equal(first.message.messageId, second.message.messageId);
  assert.equal(first.message.sequenceNumber, second.message.sequenceNumber);
});

test("issues and verifies jwt tokens", () => {
  const service = createService();
  const token = service.issueToken({ subject: "alice", scopes: ["admin:read"] });
  const verified = service.verifyToken(token.accessToken);
  assert.equal(verified.valid, true);
  assert.equal(verified.payload?.sub, "alice");
});
