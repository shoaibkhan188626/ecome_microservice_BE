# Phase 3 Plan — Product Completeness

Status: in progress (branch `feat/phase3-product`).
Phase 2A (runtime proof) and Phase 2B (production packaging) are merged.
Phase 4 database direction is recorded in `docs/adr/0001-phase4-databases.md`;
Phase 3 code must stay persistence-agnostic where practical so that
migration does not require rewriting domain logic.

## Slices, in order

1. **Payment proof**
   - Duplicate Razorpay webhook e2e (`pnpm e2e:webhook`): signed
     `payment.captured` delivery sent twice; second delivery must be
     recognised as already processed and stock must move exactly once.
   - Real Razorpay test-mode verification with test keys (needs owner keys):
     create order, pay in test mode, webhook confirms, failure case refunds
     path documented honestly.
2. **OpenAPI generation**
   - Generate `docs/api/openapi/openapi.yaml` from the actual route table
     (89 routes) with auth model per route; CI check that spec and routes
     cannot drift silently.
3. **Multi-vendor foundation**
   - Vendor onboarding + approval states, vendor-scoped catalog/inventory
     ownership, order splitting by vendor, payout ledger records (no real
     money movement claim until a payout provider is integrated).
4. **Storefront + admin frontend**
   - Customer storefront (browse, cart, checkout) and admin console
     (catalog, inventory, orders) against the gateway API only.
5. **Final verification**
   - One batched Docker session: full e2e suite incl. webhook duplicate,
     then containers down. PR merge only on owner approval.

## Rules carried from Phase 2

- No Docker until code is complete (RAM constraint); code, lint, unit
  tests and config validation first, runtime batched once.
- Claims match verified behaviour only. No marketplace/payout claims
  before the corresponding slice is proven.
- Founder approval gates the merge.
