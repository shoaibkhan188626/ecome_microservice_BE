# Backend Completion Roadmap

Decision (2026-12-18, owner): finish the entire backend in phases first.
Frontend (storefront + admin) and real Razorpay test-mode verification
come after the backend is complete.

## Phase 3 — Multi-vendor backend (in progress, PR #4)

Done: vendor onboarding/approval, vendor-scoped catalog, payout ledger,
OpenAPI generation, duplicate-webhook e2e script.
Remaining:

- Order splitting by vendor (vendor sub-orders + per-vendor totals)
- Vendor-scoped inventory (vendor manages stock for own SKUs only)
- Refund path completion (paid-order cancel currently TODO)
- Final batched Docker verification, merge on owner approval

## Phase 3.5 — Multi-tenancy (ADR 0002, owner decision 2026-12-18)

- Tenant entity + platform routes (auth-service)
- tenantId on every tenant-owned record; gateway tenant resolution; JWT tenant claim
- Per-tenant unique indexes; default tenant seed + backfill
- Isolation authz tests per service
- Repository layer per service and integer-paise money as Phase 4 prep

## Phase 4 — Database migration (ADR 0001)

- PostgreSQL: auth, inventory, order, payment (schema, migrations,
  repository swap per service, data migration scripts)
- Redis: cart
- MongoDB stays: catalog, notification
- Compose + CI updated; full e2e suite green on the new stores

## Phase 5 — Backend hardening and scale

- Search indexing for catalog, caching strategy per service
- Event contract versioning, OpenTelemetry tracing, object storage for media
- Rate limiting / abuse controls review, audit logging
- Observability: dashboards, alerts, tracing across services
- Load test with honest numbers; fix what breaks
- Backup/restore drill on the Phase 4 stores

## After backend

- Razorpay test-mode verification with owner test keys
- Storefront + admin frontend against the gateway API
