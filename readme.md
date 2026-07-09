# HCS Mesh

HCS Mesh is a library-first messaging platform scaffold with a durable `platform-api`, a `mirror-worker`, and a strict mock Hedera provider abstraction. It is designed to show production-minded architecture choices without pretending unfinished features already exist.

This v1 intentionally focuses on what is implemented today:

- durable topics, messages, checkpoints, audit logs, and mirror state in PostgreSQL
- scope-protected REST APIs owned directly by `platform-api`
- at-least-once SSE streaming
- idempotent publish handling
- a mock Hedera provider behind a clean provider port
- Docker Compose boot with migrations, Prometheus, and Grafana

It does not claim stable support for OAuth, RBAC, HTS gating, JSON-RPC relay flows, WebSockets, retry queues, dead-letter queues, or exactly-once delivery. Those remain future work.

## Repository Shape

The repo is split into reusable packages plus thin runtime apps:

- `packages/contracts`: stable HTTP DTOs and wire types
- `packages/core`: domain logic, auth, errors, repository/provider ports, publish and replay use cases
- `packages/persistence-postgres`: durable repository implementation and migrations
- `packages/persistence-memory`: test-only repository and fallback adapters
- `packages/hedera-port`: provider interfaces
- `packages/hedera-mock`: mock consensus and mirror provider
- `packages/http-api`: Fastify app construction, auth middleware, schemas, OpenAPI, and error handling
- `apps/platform-api`: public API runtime
- `apps/mirror-worker`: mirror polling runtime
- `apps/admin-dashboard`: example UI consuming public APIs only

## Why The Refactor Looks This Way

The earlier scaffold had a serious review problem: it advertised many microservices and platform features, but most of the behavior lived in in-memory handlers and pass-through HTTP calls. This refactor collapses that into a smaller, more honest v1:

- PostgreSQL is the source of truth.
- The mock Hedera adapter is explicit and replaceable.
- Public APIs are owned by one stable runtime instead of a gateway plus placeholder services.
- Shared packages hold the logic, so the applications prove the libraries rather than hiding logic in entrypoints.

More detail lives in [docs/architecture.md](docs/architecture.md) and [docs/design-notes.md](docs/design-notes.md).

## Stable V1 API

Public routes:

- `POST /v1/auth/token`
- `POST /v1/auth/verify`
- `GET /v1/topics`
- `POST /v1/topics`
- `GET /v1/topics/:topicId`
- `POST /v1/topics/:topicId/messages`
- `GET /v1/topics/:topicId/messages`
- `POST /v1/subscriptions`
- `GET /v1/subscriptions/:consumerGroup/checkpoints/:topicId`
- `GET /v1/topics/:topicId/stream`
- `GET /v1/admin/snapshot`

Supporting endpoints:

- `GET /health/live`
- `GET /health/ready`
- `GET /info`
- `GET /metrics`
- `GET /docs`
- `GET /openapi.json`

See [docs/api-reference.md](docs/api-reference.md) for request and response shapes.

## Local Boot

The default Compose profile is intentionally self-contained:

```bash
docker compose up --build
```

Services started by Compose:

- PostgreSQL
- Redis
- one-shot migrator
- `platform-api`
- `mirror-worker`
- `admin-dashboard`
- Nginx
- Prometheus
- Grafana

Important local URLs:

- Dashboard: `http://localhost:8080`
- API: `http://localhost:4111`
- OpenAPI UI: `http://localhost:8080/docs/`
- OpenAPI JSON: `http://localhost:4111/openapi.json`
- Prometheus: `http://localhost:9090`
- Grafana: `http://localhost:3001`

For local demo use, Compose enables `ALLOW_INSECURE_TOKEN_ISSUANCE=true`. That is a bootstrap convenience only. Production deployments should disable it and front token issuance with a real identity provider.

## Example Flow

Issue a bootstrap token:

```bash
curl -X POST http://localhost:4111/v1/auth/token \
  -H "content-type: application/json" \
  -d '{
    "subject":"local-admin",
    "scopes":["admin:read","topics:read","topics:write","messages:read","messages:write"]
  }'
```

Create a topic:

```bash
curl -X POST http://localhost:4111/v1/topics \
  -H "content-type: application/json" \
  -H "authorization: Bearer <token>" \
  -d '{
    "name":"orders",
    "acl":{"publishers":["checkout"],"subscribers":["orders-projection"]}
  }'
```

Publish:

```bash
curl -X POST http://localhost:4111/v1/topics/orders/messages \
  -H "content-type: application/json" \
  -H "authorization: Bearer <token>" \
  -d '{
    "publisherId":"checkout",
    "idempotencyKey":"order-123-created",
    "payload":{"orderId":"123","status":"CREATED"}
  }'
```

Replay:

```bash
curl "http://localhost:4111/v1/topics/orders/messages?afterSequence=0&consumerGroup=orders-projection" \
  -H "authorization: Bearer <token>"
```

## Validation

Local validation run in this environment:

- `npm run typecheck`
- `npm run test`

Additional validation wired into CI:

- `npm run audit`
- `npm run lint`
- `npm run build`
- `docker compose build`
- `docker compose up -d`
- `npm run smoke`

The audit policy and the current documented dependency exception are tracked in [docs/security-notes.md](docs/security-notes.md).

## Benchmarks

The repo includes a small benchmark harness:

```bash
npm run benchmark
```

That harness is intentionally small. It is meant to provide repeatable baseline numbers for publish and replay, not to replace full load testing. See [docs/benchmarks.md](docs/benchmarks.md).

## Additional Docs

- [docs/architecture.md](docs/architecture.md)
- [docs/api-reference.md](docs/api-reference.md)
- [docs/deployment.md](docs/deployment.md)
- [docs/design-notes.md](docs/design-notes.md)
- [docs/security-notes.md](docs/security-notes.md)

## Roadmap

Near-term follow-ups:

- replace the mock provider with a real Hedera SDK adapter
- disable insecure token issuance by default outside local Compose
- add richer integration tests against live Postgres and Redis in CI
- add trace propagation and richer operational dashboards
- add HTS gating and broader authorization models only when they are truly implemented
