# Design Notes

## Why The Service Count Shrunk

The old shape suggested a large microservice deployment, but most of the behavior was either duplicated or in-memory. Keeping that topology would have made the repo look more advanced than it really was.

The current v1 keeps only the deployables that have clear runtime value:

- `platform-api`
- `mirror-worker`
- `admin-dashboard`

Everything else moved into packages or was deferred until it has real behavior.

## Why PostgreSQL Owns State

Durable replay and checkpoint semantics are the center of this project. Using PostgreSQL as the source of truth means:

- replay behavior is explainable
- mirror state survives restarts
- idempotency checks do not vanish on process restart

## Why SSE Is The Only Stable Stream Surface

SSE is enough for a clear at-least-once streaming story in v1 and avoids adding a second transport surface before the first one is well tested.

WebSockets can come later if the system truly needs richer bidirectional behavior.

## Why Insecure Token Issuance Exists At All

`POST /v1/auth/token` is kept because the local dashboard and smoke tests need a zero-config way to get started. That route is therefore explicitly treated as bootstrap behavior, not as a production identity solution.

The Compose profile enables it. Real deployments should disable it.
