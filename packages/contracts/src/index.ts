export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export type DeliverySemantics = "AT_LEAST_ONCE_WITH_IDEMPOTENCY";
export type TopicStatus = "ACTIVE" | "PAUSED";
export type SubscriptionProtocol = "SSE";
export type HederaMode = "mock" | "testnet" | "mainnet";

export interface ErrorEnvelope {
  code: string;
  message: string;
  details?: JsonValue;
  requestId: string;
}

export interface TokenClaimsDto {
  sub: string;
  roles: string[];
  scopes: string[];
  jti: string;
  iat: number;
  exp: number;
}

export interface AuthTokenRequest {
  subject: string;
  roles?: string[];
  scopes?: string[];
  ttlSeconds?: number;
}

export interface AuthTokenResponse {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  subject: string;
  roles: string[];
  scopes: string[];
}

export interface AuthVerifyRequest {
  token: string;
}

export interface AuthVerifyResponse {
  valid: boolean;
  payload?: TokenClaimsDto;
}

export interface TopicAclDto {
  publishers: string[];
  subscribers: string[];
}

export interface TokenGateDto {
  tokenId?: string;
  nftCollectionId?: string;
  minimumBalance?: number;
}

export interface TopicDto {
  id: string;
  name: string;
  memo: string;
  partitions: number;
  retentionHours: number;
  acl: TopicAclDto;
  createdAt: string;
  updatedAt: string;
  status: TopicStatus;
}

export interface TopicListResponse {
  items: TopicDto[];
  total: number;
}

export interface CreateTopicRequest {
  name: string;
  memo?: string;
  partitions?: number;
  retentionHours?: number;
  acl?: TopicAclDto;
}

export interface PublishMessageRequest {
  publisherId: string;
  payload: JsonValue;
  idempotencyKey?: string;
  metadata?: Record<string, string>;
  partitionKey?: string;
  orderingKey?: string;
}

export interface MessageDto {
  messageId: string;
  topicId: string;
  publisherId: string;
  payload: JsonValue;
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

export interface PublishMessageResponse {
  accepted: boolean;
  deliverySemantics: DeliverySemantics;
  message: MessageDto;
}

export interface MessageListResponse {
  topicId: string;
  items: MessageDto[];
  total: number;
  nextAfterSequence: number | null;
}

export interface CreateSubscriptionRequest {
  topicId: string;
  consumerGroup: string;
}

export interface SubscriptionDto {
  id: string;
  topicId: string;
  consumerGroup: string;
  protocol: SubscriptionProtocol;
  createdAt: string;
}

export interface CheckpointDto {
  consumerGroup: string;
  topicId: string;
  sequenceNumber: number;
  consensusTimestamp: string | null;
  updatedAt: string;
}

export interface MirrorStatusDto {
  mode: HederaMode;
  lastMirroredSequence: number;
  lag: number;
  mirroredEvents: number;
  lastPollAt: string | null;
}

export interface AdminSnapshotDto {
  generatedAt: string;
  topics: TopicDto[];
  latestMessage: {
    totalMessages: number;
    latestSequence: number;
  };
  mirror: MirrorStatusDto;
  health: Array<{
    name: string;
    ok: boolean;
    detail: string;
  }>;
}
