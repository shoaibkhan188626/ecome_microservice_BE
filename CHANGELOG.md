# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
semantic versioning. Entries describe verified behaviour only.

## [Unreleased] — Phase 2B: production packaging

### Added

- Production MongoDB runs as a single-node replica set (`rs0`) with keyfile
  internal authentication, so order transactions work in production.
  `MONGO_REPLICA_KEY` is required and documented in `.env.example`.
- Operations runbook (`docs/runbooks/operations.md`): health, logs, backup
  and restore, common incidents, secret rotation, scaling notes.
- MIT `LICENSE` file.
- This changelog.

### Changed

- README states the honest scope — single-store, white-label — and documents
  the verified checkout flow with seed and e2e commands.

## [1.0.0] — 2026-12-18 — Phase 2A: runtime verified

### Added

- Runtime health smoke check (`pnpm smoke:health`) for all 8 services.
- Idempotent admin seed (`seed:admin` in auth-service) and catalog seed
  (`pnpm seed:catalog`) for category, product and inventory.
- Checkout end-to-end verification (`pnpm e2e:checkout`) and failure cases
  (`pnpm e2e:failures`): insufficient stock, uncaptured payment, duplicate
  confirmation.
- Development MongoDB as a single-node replica set; `PAYMENT_MOCK_MODE`
  wired through development Compose (ignored in production).

### Fixed

- Inventory availability contract (`Math.max`, `canFulfill`) and commit
  validation, with entity tests.
- Category slug/path and order number are generated before validation
  instead of after it.
- Stock-movement audit statics are registered correctly, so movements are
  recorded.
- Explicit payment mock mode wins over configured placeholder credentials.
- Order creation releases inventory reservations when it fails instead of
  leaking reserved stock.
- Husky hooks use `pnpm exec` in this pnpm-only repository.

### Verified

- Full Compose stack healthy (8/8), catalog seed idempotent, checkout e2e
  pass (order confirmed/paid, stock decremented), failure cases pass.
- CI: lint, format, tests, Compose validation and 8 Docker builds.

## [0.1.0] — 2026-12-17 — Phase 0/1: hardening baseline

### Added

- GitHub Actions CI: frozen-lockfile install, lint, format check, tests,
  Compose validation, per-service Docker builds.
- Production Compose with no default secrets, only the gateway published,
  non-root read-only services with dropped capabilities.
- Authorization hardening across catalog, inventory and payment routes;
  payment verification fails closed before inventory commit.

[Unreleased]: https://github.com/shoaibkhan188626/ecome_microservice_BE/compare/256ddbb...HEAD
[1.0.0]: https://github.com/shoaibkhan188626/ecome_microservice_BE/pull/2
[0.1.0]: https://github.com/shoaibkhan188626/ecome_microservice_BE/pull/1
