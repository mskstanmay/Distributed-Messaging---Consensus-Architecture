export type HederaMode = "mock" | "testnet" | "mainnet";

export interface HederaPublishInput {
  messageId: string;
  topicId: string;
  topicMemo: string;
  publisherId: string;
  partitionKey: string;
  orderingKey: string;
  integrityHash: string;
  publishedAt: string;
}

export interface HederaConsensusRecord {
  transactionId: string;
  sequenceNumber: number;
  topicSequenceNumber: number;
  consensusTimestamp: string;
  topicMemo: string;
}

export interface HederaMirrorEvent extends HederaConsensusRecord {
  topicId: string;
  messageId: string;
  integrityHash: string;
}

export interface HederaDependencyStatus {
  name: string;
  ok: boolean;
  detail: string;
}

export interface MockHederaLedger {
  allocateConsensusRecord(input: HederaPublishInput): Promise<HederaConsensusRecord>;
  listMirrorEvents(afterSequence: number, limit: number): Promise<HederaMirrorEvent[]>;
}

export interface HederaProvider {
  readonly mode: HederaMode;
  publishMessage(input: HederaPublishInput): Promise<HederaConsensusRecord>;
  fetchMirrorEvents(afterSequence: number, limit: number): Promise<HederaMirrorEvent[]>;
  readiness(): Promise<HederaDependencyStatus>;
}
