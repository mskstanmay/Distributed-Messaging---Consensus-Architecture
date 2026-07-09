import {
  AdminSnapshotDto,
  AuthTokenResponse,
  CheckpointDto,
  MessageDto,
  MirrorStatusDto,
  SubscriptionDto,
  TokenClaimsDto,
  TopicDto,
} from "@hcs-mesh/contracts";
import { Checkpoint, MessageRecord, MirrorState, Subscription, TokenClaims, Topic } from "./domain";

export function toTopicDto(topic: Topic): TopicDto {
  return { ...topic };
}

export function toMessageDto(message: MessageRecord): MessageDto {
  return {
    messageId: message.messageId,
    topicId: message.topicId,
    publisherId: message.publisherId,
    payload: JSON.parse(message.payloadJson) as MessageDto["payload"],
    metadata: message.metadata,
    partitionKey: message.partitionKey,
    orderingKey: message.orderingKey,
    idempotencyKey: message.idempotencyKey,
    integrityHash: message.integrityHash,
    topicMemo: message.topicMemo,
    transactionId: message.transactionId,
    sequenceNumber: message.sequenceNumber,
    topicSequenceNumber: message.topicSequenceNumber,
    consensusTimestamp: message.consensusTimestamp,
    mirroredAt: message.mirroredAt,
    status: message.status,
  };
}

export function toSubscriptionDto(subscription: Subscription): SubscriptionDto {
  return { ...subscription };
}

export function toCheckpointDto(checkpoint: Checkpoint): CheckpointDto {
  return { ...checkpoint };
}

export function toMirrorStatusDto(state: MirrorState): MirrorStatusDto {
  return { ...state };
}

export function toTokenClaimsDto(claims: TokenClaims): TokenClaimsDto {
  return { ...claims };
}

export function toAuthTokenResponse(token: string, claims: TokenClaims): AuthTokenResponse {
  return {
    accessToken: token,
    tokenType: "Bearer",
    expiresIn: claims.exp - claims.iat,
    subject: claims.sub,
    roles: claims.roles,
    scopes: claims.scopes,
  };
}

export function toAdminSnapshotDto(input: {
  topics: Topic[];
  totalMessages: number;
  latestSequence: number;
  mirror: MirrorState;
  health: Array<{ name: string; ok: boolean; detail: string }>;
}): AdminSnapshotDto {
  return {
    generatedAt: new Date().toISOString(),
    topics: input.topics.map(toTopicDto),
    latestMessage: {
      totalMessages: input.totalMessages,
      latestSequence: input.latestSequence,
    },
    mirror: toMirrorStatusDto(input.mirror),
    health: input.health,
  };
}
