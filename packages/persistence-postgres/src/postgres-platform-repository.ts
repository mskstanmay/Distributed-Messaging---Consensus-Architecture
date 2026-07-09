import { randomUUID } from "node:crypto";
import { Pool, PoolClient } from "pg";
import { HederaConsensusRecord, HederaMirrorEvent, MockHederaLedger } from "@hcs-mesh/hedera-port";
import { AuditLogEntry, Checkpoint, MessageRecord, MirrorState, Subscription, Topic } from "@hcs-mesh/core";
import { MessageCreateInput, MessageQuery, PlatformRepository, TopicCreateInput } from "@hcs-mesh/core";

function rowToTopic(row: Record<string, unknown>): Topic {
  return {
    id: String(row.id),
    name: String(row.name),
    memo: String(row.memo),
    partitions: Number(row.partitions),
    retentionHours: Number(row.retention_hours),
    acl: row.acl as Topic["acl"],
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
    status: row.status as Topic["status"],
  };
}

function rowToMessage(row: Record<string, unknown>): MessageRecord {
  return {
    messageId: String(row.message_id),
    topicId: String(row.topic_id),
    publisherId: String(row.publisher_id),
    payloadJson: JSON.stringify(row.payload_json),
    metadata: (row.metadata as Record<string, string>) ?? {},
    partitionKey: String(row.partition_key),
    orderingKey: String(row.ordering_key),
    idempotencyKey: row.idempotency_key ? String(row.idempotency_key) : undefined,
    integrityHash: String(row.integrity_hash),
    topicMemo: String(row.topic_memo),
    transactionId: String(row.transaction_id),
    sequenceNumber: Number(row.sequence_number),
    topicSequenceNumber: Number(row.topic_sequence_number),
    consensusTimestamp: new Date(String(row.consensus_timestamp)).toISOString(),
    mirroredAt: row.mirrored_at ? new Date(String(row.mirrored_at)).toISOString() : undefined,
    status: row.status as MessageRecord["status"],
  };
}

function rowToCheckpoint(row: Record<string, unknown>): Checkpoint {
  return {
    consumerGroup: String(row.consumer_group),
    topicId: String(row.topic_id),
    sequenceNumber: Number(row.sequence_number),
    consensusTimestamp: row.consensus_timestamp ? new Date(String(row.consensus_timestamp)).toISOString() : null,
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

function rowToMirrorState(row: Record<string, unknown>): MirrorState {
  return {
    mode: row.mode as MirrorState["mode"],
    lastMirroredSequence: Number(row.last_mirrored_sequence),
    lag: Number(row.lag),
    mirroredEvents: Number(row.mirrored_events),
    lastPollAt: row.last_poll_at ? new Date(String(row.last_poll_at)).toISOString() : null,
  };
}

async function withTransaction<T>(pool: Pool, callback: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export class PostgresPlatformRepository implements PlatformRepository, MockHederaLedger {
  constructor(private readonly pool: Pool) {}

  async ping(): Promise<void> {
    await this.pool.query("SELECT 1");
  }

  async listTopics(): Promise<Topic[]> {
    const result = await this.pool.query("SELECT * FROM topics ORDER BY name ASC");
    return result.rows.map(rowToTopic);
  }

  async getTopic(topicId: string): Promise<Topic | null> {
    const result = await this.pool.query("SELECT * FROM topics WHERE id = $1", [topicId]);
    return result.rowCount ? rowToTopic(result.rows[0]) : null;
  }

  async createTopic(input: TopicCreateInput): Promise<Topic> {
    const result = await this.pool.query(
      `INSERT INTO topics (id, name, memo, partitions, retention_hours, acl, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'ACTIVE', $7, $8)
       RETURNING *`,
      [
        input.id,
        input.name,
        input.memo,
        input.partitions,
        input.retentionHours,
        JSON.stringify(input.acl),
        input.createdAt,
        input.updatedAt,
      ],
    );

    return rowToTopic(result.rows[0]);
  }

  async findMessageByIdempotencyKey(topicId: string, idempotencyKey: string): Promise<MessageRecord | null> {
    const result = await this.pool.query(
      "SELECT * FROM messages WHERE topic_id = $1 AND idempotency_key = $2",
      [topicId, idempotencyKey],
    );
    return result.rowCount ? rowToMessage(result.rows[0]) : null;
  }

  async insertMessage(input: MessageCreateInput): Promise<MessageRecord> {
    const result = await this.pool.query(
      `INSERT INTO messages (
        message_id,
        topic_id,
        publisher_id,
        payload_json,
        metadata,
        partition_key,
        ordering_key,
        idempotency_key,
        integrity_hash,
        topic_memo,
        transaction_id,
        sequence_number,
        topic_sequence_number,
        consensus_timestamp,
        status
      ) VALUES (
        $1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'FINAL'
      )
      RETURNING *`,
      [
        input.messageId,
        input.topicId,
        input.publisherId,
        input.payloadJson,
        JSON.stringify(input.metadata),
        input.partitionKey,
        input.orderingKey,
        input.idempotencyKey ?? null,
        input.integrityHash,
        input.topicMemo,
        input.transactionId,
        input.sequenceNumber,
        input.topicSequenceNumber,
        input.consensusTimestamp,
      ],
    );

    return rowToMessage(result.rows[0]);
  }

  async listMessages(query: MessageQuery): Promise<MessageRecord[]> {
    const values: unknown[] = [query.topicId];
    const predicates = ["topic_id = $1"];

    if (query.afterSequence !== undefined) {
      values.push(query.afterSequence);
      predicates.push(`sequence_number > $${values.length}`);
    }

    if (query.afterConsensusTimestamp) {
      values.push(query.afterConsensusTimestamp);
      predicates.push(`consensus_timestamp > $${values.length}`);
    }

    values.push(query.limit);

    const result = await this.pool.query(
      `SELECT * FROM messages
       WHERE ${predicates.join(" AND ")}
       ORDER BY sequence_number ASC
       LIMIT $${values.length}`,
      values,
    );

    return result.rows.map(rowToMessage);
  }

  async countMessages(): Promise<number> {
    const result = await this.pool.query("SELECT COUNT(*)::bigint AS count FROM messages");
    return Number(result.rows[0].count);
  }

  async latestSequence(): Promise<number> {
    const result = await this.pool.query("SELECT COALESCE(MAX(sequence_number), 0)::bigint AS latest FROM messages");
    return Number(result.rows[0].latest);
  }

  async createSubscription(topicId: string, consumerGroup: string, createdAt: string): Promise<Subscription> {
    const existing = await this.pool.query(
      "SELECT * FROM subscriptions WHERE topic_id = $1 AND consumer_group = $2",
      [topicId, consumerGroup],
    );

    if (existing.rowCount) {
      return {
        id: String(existing.rows[0].id),
        topicId,
        consumerGroup,
        protocol: "SSE",
        createdAt: new Date(String(existing.rows[0].created_at)).toISOString(),
      };
    }

    const result = await this.pool.query(
      `INSERT INTO subscriptions (id, topic_id, consumer_group, protocol, created_at)
       VALUES ($1, $2, $3, 'SSE', $4)
       RETURNING *`,
      [randomUUID(), topicId, consumerGroup, createdAt],
    );

    return {
      id: String(result.rows[0].id),
      topicId,
      consumerGroup,
      protocol: "SSE",
      createdAt: new Date(String(result.rows[0].created_at)).toISOString(),
    };
  }

  async getCheckpoint(consumerGroup: string, topicId: string): Promise<Checkpoint | null> {
    const result = await this.pool.query(
      "SELECT * FROM checkpoints WHERE consumer_group = $1 AND topic_id = $2",
      [consumerGroup, topicId],
    );
    return result.rowCount ? rowToCheckpoint(result.rows[0]) : null;
  }

  async upsertCheckpoint(checkpoint: Checkpoint): Promise<Checkpoint> {
    const result = await this.pool.query(
      `INSERT INTO checkpoints (consumer_group, topic_id, sequence_number, consensus_timestamp, updated_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (consumer_group, topic_id)
       DO UPDATE SET
         sequence_number = EXCLUDED.sequence_number,
         consensus_timestamp = EXCLUDED.consensus_timestamp,
         updated_at = EXCLUDED.updated_at
       RETURNING *`,
      [
        checkpoint.consumerGroup,
        checkpoint.topicId,
        checkpoint.sequenceNumber,
        checkpoint.consensusTimestamp,
        checkpoint.updatedAt,
      ],
    );

    return rowToCheckpoint(result.rows[0]);
  }

  async appendAuditLog(entry: AuditLogEntry): Promise<void> {
    await this.pool.query(
      `INSERT INTO audit_logs (id, actor, action, resource_type, resource_id, details_json, created_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
      [entry.id, entry.actor, entry.action, entry.resourceType, entry.resourceId, entry.detailsJson, entry.createdAt],
    );
  }

  async getMirrorState(): Promise<MirrorState> {
    const result = await this.pool.query("SELECT * FROM mirror_state WHERE provider_name = 'default'");
    return rowToMirrorState(result.rows[0]);
  }

  async setMirrorState(state: MirrorState): Promise<void> {
    await this.pool.query(
      `UPDATE mirror_state
       SET mode = $1, last_mirrored_sequence = $2, lag = $3, mirrored_events = $4, last_poll_at = $5
       WHERE provider_name = 'default'`,
      [state.mode, state.lastMirroredSequence, state.lag, state.mirroredEvents, state.lastPollAt],
    );
  }

  async markMirrored(events: HederaMirrorEvent[], mirroredAt: string): Promise<void> {
    if (events.length === 0) {
      return;
    }

    const ids = events.map((event) => event.messageId);
    await this.pool.query(
      `UPDATE messages
       SET mirrored_at = $2, status = 'MIRRORED'
       WHERE message_id = ANY($1::uuid[])`,
      [ids, mirroredAt],
    );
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
    return withTransaction(this.pool, async (client) => {
      const sequenceResult = await client.query("SELECT nextval('global_sequence') AS sequence_number");
      const topicResult = await client.query(
        `INSERT INTO topic_counters (topic_id, current_sequence)
         VALUES ($1, 1)
         ON CONFLICT (topic_id)
         DO UPDATE SET current_sequence = topic_counters.current_sequence + 1
         RETURNING current_sequence`,
        [input.topicId],
      );
      const clockResult = await client.query("SELECT NOW() AS consensus_timestamp");
      const sequenceNumber = Number(sequenceResult.rows[0].sequence_number);
      const topicSequenceNumber = Number(topicResult.rows[0].current_sequence);
      const consensusTimestamp = new Date(String(clockResult.rows[0].consensus_timestamp)).toISOString();

      return {
        transactionId: `0.0.5005-${sequenceNumber}`,
        sequenceNumber,
        topicSequenceNumber,
        consensusTimestamp,
        topicMemo: input.topicMemo,
      };
    });
  }

  async listMirrorEvents(afterSequence: number, limit: number): Promise<HederaMirrorEvent[]> {
    const result = await this.pool.query(
      `SELECT topic_id, message_id, integrity_hash, topic_memo, transaction_id, sequence_number, topic_sequence_number, consensus_timestamp
       FROM messages
       WHERE sequence_number > $1
       ORDER BY sequence_number ASC
       LIMIT $2`,
      [afterSequence, limit],
    );

    return result.rows.map((row: Record<string, unknown>) => ({
      topicId: String(row.topic_id),
      messageId: String(row.message_id),
      integrityHash: String(row.integrity_hash),
      topicMemo: String(row.topic_memo),
      transactionId: String(row.transaction_id),
      sequenceNumber: Number(row.sequence_number),
      topicSequenceNumber: Number(row.topic_sequence_number),
      consensusTimestamp: new Date(String(row.consensus_timestamp)).toISOString(),
    }));
  }
}
