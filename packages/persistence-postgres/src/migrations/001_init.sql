CREATE TABLE IF NOT EXISTS topics (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  memo TEXT NOT NULL,
  partitions INTEGER NOT NULL CHECK (partitions > 0),
  retention_hours INTEGER NOT NULL CHECK (retention_hours > 0),
  acl JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS topic_counters (
  topic_id TEXT PRIMARY KEY,
  current_sequence BIGINT NOT NULL
);

CREATE SEQUENCE IF NOT EXISTS global_sequence START WITH 1 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS messages (
  message_id UUID PRIMARY KEY,
  topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  publisher_id TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  metadata JSONB NOT NULL,
  partition_key TEXT NOT NULL,
  ordering_key TEXT NOT NULL,
  idempotency_key TEXT NULL,
  integrity_hash TEXT NOT NULL,
  topic_memo TEXT NOT NULL,
  transaction_id TEXT NOT NULL UNIQUE,
  sequence_number BIGINT NOT NULL UNIQUE,
  topic_sequence_number BIGINT NOT NULL,
  consensus_timestamp TIMESTAMPTZ NOT NULL,
  mirrored_at TIMESTAMPTZ NULL,
  status TEXT NOT NULL DEFAULT 'FINAL',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS messages_topic_idempotency_key_idx
  ON messages (topic_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS messages_topic_sequence_idx
  ON messages (topic_id, sequence_number);

CREATE INDEX IF NOT EXISTS messages_topic_consensus_idx
  ON messages (topic_id, consensus_timestamp);

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY,
  topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  consumer_group TEXT NOT NULL,
  protocol TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_topic_consumer_idx
  ON subscriptions (topic_id, consumer_group);

CREATE TABLE IF NOT EXISTS checkpoints (
  consumer_group TEXT NOT NULL,
  topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  sequence_number BIGINT NOT NULL,
  consensus_timestamp TIMESTAMPTZ NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (consumer_group, topic_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  details_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS mirror_state (
  provider_name TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  last_mirrored_sequence BIGINT NOT NULL,
  lag BIGINT NOT NULL,
  mirrored_events BIGINT NOT NULL,
  last_poll_at TIMESTAMPTZ NULL
);

INSERT INTO mirror_state (
  provider_name,
  mode,
  last_mirrored_sequence,
  lag,
  mirrored_events,
  last_poll_at
)
VALUES ('default', 'mock', 0, 0, 0, NULL)
ON CONFLICT (provider_name) DO NOTHING;
