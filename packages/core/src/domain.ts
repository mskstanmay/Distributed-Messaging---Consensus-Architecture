export interface TokenClaims {
  sub: string;
  roles: string[];
  scopes: string[];
  jti: string;
  iat: number;
  exp: number;
}

export interface TopicAcl {
  publishers: string[];
  subscribers: string[];
}

export interface Topic {
  id: string;
  name: string;
  memo: string;
  partitions: number;
  retentionHours: number;
  acl: TopicAcl;
  createdAt: string;
  updatedAt: string;
  status: "ACTIVE" | "PAUSED";
}

export interface MessageRecord {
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
  mirroredAt?: string;
  status: "FINAL" | "MIRRORED";
}

export interface Subscription {
  id: string;
  topicId: string;
  consumerGroup: string;
  protocol: "SSE";
  createdAt: string;
}

export interface Checkpoint {
  consumerGroup: string;
  topicId: string;
  sequenceNumber: number;
  consensusTimestamp: string | null;
  updatedAt: string;
}

export interface MirrorState {
  mode: "mock" | "testnet" | "mainnet";
  lastMirroredSequence: number;
  lag: number;
  mirroredEvents: number;
  lastPollAt: string | null;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  action: string;
  resourceType: string;
  resourceId: string;
  detailsJson: string;
  createdAt: string;
}
