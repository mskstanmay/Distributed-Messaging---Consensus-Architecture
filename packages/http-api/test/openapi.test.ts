import assert from "node:assert/strict";
import test from "node:test";
import { Topic } from "@hcs-mesh/core";
import { PlatformService } from "@hcs-mesh/core";
import { createPlatformApiApp } from "../src/platform-api";
import { PlatformRepository, RateLimiter } from "@hcs-mesh/core";
import { AuditLogEntry, Checkpoint, MessageRecord, MirrorState, Subscription } from "@hcs-mesh/core";
import { HederaConsensusRecord, HederaMirrorEvent, HederaProvider, MockHederaLedger } from "@hcs-mesh/hedera-port";

class TestRepository implements PlatformRepository, MockHederaLedger {
  private readonly topics = new Map<string, Topic>();
  async ping() {}
  async listTopics() { return Array.from(this.topics.values()); }
  async getTopic(topicId: string) { return this.topics.get(topicId) ?? null; }
  async createTopic(input: { id: string; name: string; memo: string; partitions: number; retentionHours: number; acl: Topic["acl"]; createdAt: string; updatedAt: string; }) {
    const topic: Topic = { ...input, status: "ACTIVE" };
    this.topics.set(topic.id, topic);
    return topic;
  }
  async findMessageByIdempotencyKey() { return null; }
  async insertMessage(input: { messageId: string; topicId: string; publisherId: string; payloadJson: string; metadata: Record<string, string>; partitionKey: string; orderingKey: string; idempotencyKey?: string; integrityHash: string; topicMemo: string; transactionId: string; sequenceNumber: number; topicSequenceNumber: number; consensusTimestamp: string; }) {
    return { ...input, status: "FINAL" } satisfies MessageRecord;
  }
  async listMessages() { return []; }
  async countMessages() { return 0; }
  async latestSequence() { return 0; }
  async createSubscription(topicId: string, consumerGroup: string, createdAt: string) { return { id: "sub-1", topicId, consumerGroup, protocol: "SSE", createdAt } satisfies Subscription; }
  async getCheckpoint() { return null as Checkpoint | null; }
  async upsertCheckpoint(checkpoint: Checkpoint) { return checkpoint; }
  async appendAuditLog(_entry: AuditLogEntry) {}
  async getMirrorState() { return { mode: "mock", lastMirroredSequence: 0, lag: 0, mirroredEvents: 0, lastPollAt: null } satisfies MirrorState; }
  async setMirrorState(_state: MirrorState) {}
  async markMirrored(_events: HederaMirrorEvent[], _mirroredAt: string) {}
  async allocateConsensusRecord(input: { topicId: string; topicMemo: string; messageId: string; publisherId: string; partitionKey: string; orderingKey: string; integrityHash: string; publishedAt: string; }): Promise<HederaConsensusRecord> {
    return { transactionId: "0.0.5005-1", sequenceNumber: 1, topicSequenceNumber: 1, consensusTimestamp: new Date().toISOString(), topicMemo: input.topicMemo };
  }
  async listMirrorEvents() { return []; }
}

class TestProvider implements HederaProvider {
  readonly mode = "mock" as const;
  constructor(private readonly ledger: MockHederaLedger) {}
  publishMessage(input: { messageId: string; topicId: string; topicMemo: string; publisherId: string; partitionKey: string; orderingKey: string; integrityHash: string; publishedAt: string; }) { return this.ledger.allocateConsensusRecord(input); }
  fetchMirrorEvents(afterSequence: number, limit: number) { return this.ledger.listMirrorEvents(afterSequence, limit); }
  async readiness() { return { name: "hedera-provider", ok: true, detail: "test provider ready" }; }
}

class TestRateLimiter implements RateLimiter {
  async check() {}
  async readiness() { return { name: "rate-limiter", ok: true, detail: "test limiter ready" }; }
}

test("openapi publishes stable v1 routes", async () => {
  const repository = new TestRepository();
  const service = new PlatformService({
    repository,
    provider: new TestProvider(repository),
    rateLimiter: new TestRateLimiter(),
    jwtSecret: "secret",
    maxPayloadBytes: 1024,
    publishLimitPerMinute: 10,
  });

  const { app } = await createPlatformApiApp({
    serviceName: "platform-api",
    serviceVersion: "0.1.0",
    port: 4300,
    dependencyChecks: [],
    platformService: service,
    allowInsecureTokenIssuance: true,
  });

  const spec = await app.inject({
    method: "GET",
    url: "/openapi.json",
  });

  const body = spec.json() as { paths: Record<string, unknown> };
  assert.ok(body.paths["/v1/topics"]);
  assert.ok(body.paths["/v1/topics/{topicId}/messages"]);
  assert.ok(body.paths["/v1/admin/snapshot"]);
  await app.close();
});
