# ADR 0001 — Phase 4 database per service

Date: 2026-12-18. Status: accepted direction, not yet implemented.

## Decision

In Phase 4 the persistence layer moves to:

| Service      | Phase 4 store | Why                                                           |
| ------------ | ------------- | ------------------------------------------------------------- |
| Auth         | PostgreSQL    | Users, roles, sessions are relational.                        |
| Inventory    | PostgreSQL    | Stock counts and reservations need row locking + strict ACID. |
| Order        | PostgreSQL    | Order state machine and line items are relational.            |
| Payment      | PostgreSQL    | Money ledger: constraints and auditability first.             |
| Cart         | Redis         | Ephemeral, key-value shaped, TTL-friendly.                    |
| Catalog      | MongoDB       | Products are document-shaped (variants, attributes).          |
| Notification | MongoDB       | Append-only logs and templates.                               |
| Gateway      | none          | Stateless proxy.                                              |

Today (Phase 3) everything runs on one MongoDB replica set with a
database per service, Redis for cache/session support and RabbitMQ for
events. That setup is verified in dev and prod modes and stays until
Phase 4.

## Consequences for Phase 3 code

- Domain services talk to repositories/models behind the existing service
  boundaries; do not leak Mongo-specific query shapes across services.
- Cross-service consistency stays event/outbox based, never shared tables
  or shared collections, so each service can migrate independently.
- Idempotency keys and webhook event records must be designed as
  relational-friendly rows (unique provider event id), which they already
  are.
- Cart code should avoid Mongo-only features so the Redis move is a
  repository swap, not a rewrite.
