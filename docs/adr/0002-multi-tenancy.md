# ADR 0002 — Multi-tenancy

Date: 2026-12-18. Status: accepted (owner decision: "we want multi tenant").

## Decision

One deployment serves many tenants (stores). A tenant is a store brand
with its own catalog, vendors, orders and settings. Multi-vendor happens
inside a tenant.

## Model

- **Shared database, tenant-scoped rows.** Every tenant-owned record
  carries `tenantId`. No database-per-tenant: operational cost stays
  flat and Phase 4 PostgreSQL row-level security can enforce isolation.
- **Tenant resolution at the gateway**: `x-tenant-slug` header (later:
  subdomain). The gateway resolves slug -> tenant and forwards
  `x-tenant-id`; services never trust a tenant id from the request body.
- **JWT carries `tenantId`** for tenant-scoped users (customer, vendor,
  tenant admin). Platform `super_admin` has no tenant and manages tenants.
- **Uniqueness becomes per-tenant**: product SKU, category slug, vendor
  slug, user email are unique within a tenant, not globally.
- **Default tenant**: existing single-store data belongs to a seeded
  `default` tenant, so migration is additive, never destructive.

## Rollout order

1. Tenant entity + platform admin routes (auth-service) — done first.
2. `tenantId` on user/vendor (auth), product/category (catalog),
   inventory, cart, order, payment/payout, notification.
3. Gateway tenant resolution + JWT claim; services scope every query.
4. Per-tenant unique indexes; seed default tenant; backfill script.
5. Isolation tests: tenant A can never read/write tenant B data —
   authz test matrix per service, same style as payment-authz tests.
6. Phase 4 PostgreSQL: `tenant_id` column + RLS policies as the
   enforcement backstop beneath application scoping.

## Consequences

- Every new query in Phase 3+ code must be tenant-scoped from birth.
- Money stays integer paise in Phase 4 schemas (see roadmap).
- Repository layer (Phase 4 prep) takes tenant context explicitly, so
  scoping cannot be forgotten at call sites.

> Migration note: existing deployments must drop the old single-field unique indexes (product slug/sku, category slug/path, user email, vendor slug, inventory sku) once, or Mongo keeps enforcing global uniqueness alongside the new compound tenant indexes.
