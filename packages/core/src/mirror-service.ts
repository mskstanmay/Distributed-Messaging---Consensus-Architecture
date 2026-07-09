import { HederaProvider } from "@hcs-mesh/hedera-port";
import { PlatformRepository } from "./ports";

export class MirrorService {
  constructor(
    private readonly repository: PlatformRepository,
    private readonly provider: HederaProvider,
  ) {}

  async poll(limit = 100): Promise<{ mirrored: number; lastMirroredSequence: number }> {
    const current = await this.repository.getMirrorState();
    const events = await this.provider.fetchMirrorEvents(current.lastMirroredSequence, limit);
    const mirroredAt = new Date().toISOString();

    if (events.length > 0) {
      await this.repository.markMirrored(events, mirroredAt);
    }

    const latestMirrored = events.at(-1)?.sequenceNumber ?? current.lastMirroredSequence;
    const latestPersistedSequence = await this.repository.latestSequence();

    await this.repository.setMirrorState({
      mode: this.provider.mode,
      lastMirroredSequence: latestMirrored,
      lag: Math.max(0, latestPersistedSequence - latestMirrored),
      mirroredEvents: current.mirroredEvents + events.length,
      lastPollAt: mirroredAt,
    });

    return {
      mirrored: events.length,
      lastMirroredSequence: latestMirrored,
    };
  }
}
