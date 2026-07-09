import { randomUUID } from "node:crypto";
import { HederaConsensusRecord, HederaMirrorEvent, MockHederaLedger } from "@hcs-mesh/hedera-port";
import { AuditLogEntry, Checkpoint, MessageRecord, MirrorState, RateLimitError, Subscription, Topic } from "@hcs-mesh/core";
import { MessageCreateInput, MessageQuery, PlatformRepository, RateLimiter, TopicCreateInput } from "@hcs-mesh/core";

export class InMemoryPlatformRepository implements PlatformRepository, MockHederaLedger {
  private readonly topics = new Map<string, Topic>();
  private readonly messages: MessageRecord[] = [];
  private readonly checkpoints = new Map<string, Checkpoint>();
  private readonly subscriptions = new Map<string, Subscription>();
  private readonly auditLogs: AuditLogEntry[] = [];
  private mirrorState: MirrorState = {
    mode: "mock",
    lastMirroredSequence: 0,
    lag: 0,
    mirroredEvents: 0,
    lastPollAt: null,
  };

  async ping(): Promise<void> {}

  async listTopics(): Promise<Topic[]> {
    return Array.from(this.topics.values()).sort((left, right) => left.name.localeCompare(right.name));
  }

  async getTopic(topicId: string): Promise<Topic | null> {
    return this.topics.get(topicId) ?? null;
  }

  async createTopic(input: TopicCreateInput): Promise<Topic> {
    const topic: Topic = {
      ...input,
      status: "ACTIVE",
    };
    this.topics.set(topic.id, topic);
    return topic;
  }

  async findMessageByIdempotencyKey(topicId: string, idempotencyKey: string): Promise<MessageRecord | null> {
    return this.messages.find((message) => message.topicId === topicId && message.idempotencyKey === idempotencyKey) ?? null;
  }

  async insertMessage(input: MessageCreateInput): Promise<MessageRecord> {
    const record: MessageRecord = {
      ...input,
      status: "FINAL",
    };
    this.messages.push(record);
    return record;
  }

  async listMessages(query: MessageQuery): Promise<MessageRecord[]> {
    return this.messages
      .filter((message) => {
        if (message.topicId !== query.topicId) {
          return false;
        }

        if (query.afterSequence && message.sequenceNumber <= query.afterSequence) {
          return false;
        }

        if (query.afterConsensusTimestamp && message.consensusTimestamp <= query.afterConsensusTimestamp) {
          return false;
        }

        return true;
      })
      .sort((left, right) => left.sequenceNumber - right.sequenceNumber)
      .slice(0, query.limit);
  }

  async countMessages(): Promise<number> {
    return this.messages.length;
  }

  async latestSequence(): Promise<number> {
    return this.messages.at(-1)?.sequenceNumber ?? 0;
  }

  async createSubscription(topicId: string, consumerGroup: string, createdAt: string): Promise<Subscription> {
    const subscription: Subscription = {
      id: randomUUID(),
      topicId,
      consumerGroup,
      protocol: "SSE",
      createdAt,
    };
    this.subscriptions.set(subscription.id, subscription);
    return subscription;
  }

  async getCheckpoint(consumerGroup: string, topicId: string): Promise<Checkpoint | null> {
    return this.checkpoints.get(`${consumerGroup}:${topicId}`) ?? null;
  }

  async upsertCheckpoint(checkpoint: Checkpoint): Promise<Checkpoint> {
    this.checkpoints.set(`${checkpoint.consumerGroup}:${checkpoint.topicId}`, checkpoint);
    return checkpoint;
  }

  async appendAuditLog(entry: AuditLogEntry): Promise<void> {
    this.auditLogs.push(entry);
  }

  async getMirrorState(): Promise<MirrorState> {
    return this.mirrorState;
  }

  async setMirrorState(state: MirrorState): Promise<void> {
    this.mirrorState = state;
  }

  async markMirrored(events: HederaMirrorEvent[], mirroredAt: string): Promise<void> {
    for (const event of events) {
      const message = this.messages.find((candidate) => candidate.messageId === event.messageId);
      if (message) {
        message.mirroredAt = mirroredAt;
        message.status = "MIRRORED";
      }
    }
  }

  async allocateConsensusRecord(input: {
    messageId: string;
    topicId: string;
    topicMemo: string;
    publisherId: string;
    partitionKey: string;
    orderingKey: string;
    integrityHash: string;
    publishedAt: string;
  }): Promise<HederaConsensusRecord> {
    const sequenceNumber = this.messages.length + 1;
    const topicSequenceNumber =
      this.messages.filter((message) => message.topicId === input.topicId).length + 1;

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
      .sort((left, right) => left.sequenceNumber - right.sequenceNumber)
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

export class NoopRateLimiter implements RateLimiter {
  async check(): Promise<void> {}

  async readiness() {
    return {
      name: "rate-limiter",
      ok: true,
      detail: "memory-backed noop rate limiter",
    };
  }
}

export class MemoryWindowRateLimiter implements RateLimiter {
  private readonly counters = new Map<string, { count: number; resetAt: number }>();

  async check(subject: string, limit: number, windowSeconds: number): Promise<void> {
    const now = Date.now();
    const key = `${subject}:${windowSeconds}`;
    const current = this.counters.get(key);
    if (!current || current.resetAt <= now) {
      this.counters.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
      return;
    }

    if (current.count >= limit) {
      throw new RateLimitError();
    }

    current.count += 1;
  }

  async readiness() {
    return {
      name: "rate-limiter",
      ok: true,
      detail: "memory fixed-window rate limiter",
    };
  }
}
