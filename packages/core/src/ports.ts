import { HederaMirrorEvent } from "@hcs-mesh/hedera-port";
import { AuditLogEntry, Checkpoint, MessageRecord, MirrorState, Subscription, Topic, TopicAcl } from "./domain";

export interface TopicCreateInput {
  id: string;
  name: string;
  memo: string;
  partitions: number;
  retentionHours: number;
  acl: TopicAcl;
  createdAt: string;
  updatedAt: string;
}

export interface MessageCreateInput {
  messageId: string;
  topicId: string;
  publisherId: string;
  payloadJson: string;
  metadata: Record<string, string>;
  partitionKey: string;
  orderingKey: string;
  idempotencyKey?: string;
  integrityHash: string;
  topicMemo: string;
  transactionId: string;
  sequenceNumber: number;
  topicSequenceNumber: number;
  consensusTimestamp: string;
}

export interface MessageQuery {
  topicId: string;
  afterSequence?: number;
  afterConsensusTimestamp?: string;
  limit: number;
}

export interface PlatformRepository {
  ping(): Promise<void>;
  listTopics(): Promise<Topic[]>;
  getTopic(topicId: string): Promise<Topic | null>;
  createTopic(input: TopicCreateInput): Promise<Topic>;
  findMessageByIdempotencyKey(topicId: string, idempotencyKey: string): Promise<MessageRecord | null>;
  insertMessage(input: MessageCreateInput): Promise<MessageRecord>;
  listMessages(query: MessageQuery): Promise<MessageRecord[]>;
  countMessages(): Promise<number>;
  latestSequence(): Promise<number>;
  createSubscription(topicId: string, consumerGroup: string, createdAt: string): Promise<Subscription>;
  getCheckpoint(consumerGroup: string, topicId: string): Promise<Checkpoint | null>;
  upsertCheckpoint(checkpoint: Checkpoint): Promise<Checkpoint>;
  appendAuditLog(entry: AuditLogEntry): Promise<void>;
  getMirrorState(): Promise<MirrorState>;
  setMirrorState(state: MirrorState): Promise<void>;
  markMirrored(events: HederaMirrorEvent[], mirroredAt: string): Promise<void>;
}

export interface RateLimiter {
  check(subject: string, limit: number, windowSeconds: number): Promise<void>;
  readiness(): Promise<{ name: string; ok: boolean; detail: string }>;
}
