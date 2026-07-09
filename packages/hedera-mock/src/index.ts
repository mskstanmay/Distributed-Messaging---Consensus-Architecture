import { HederaDependencyStatus, HederaMirrorEvent, HederaProvider, MockHederaLedger, HederaPublishInput } from "@hcs-mesh/hedera-port";

export class MockHederaProvider implements HederaProvider {
  readonly mode = "mock" as const;

  constructor(private readonly ledger: MockHederaLedger) {}

  publishMessage(input: HederaPublishInput) {
    return this.ledger.allocateConsensusRecord(input);
  }

  fetchMirrorEvents(afterSequence: number, limit: number): Promise<HederaMirrorEvent[]> {
    return this.ledger.listMirrorEvents(afterSequence, limit);
  }

  async readiness(): Promise<HederaDependencyStatus> {
    return {
      name: "hedera-provider",
      ok: true,
      detail: "mock provider backed by durable application storage",
    };
  }
}
