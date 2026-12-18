# API documentation

The canonical route reference is [ROUTES.md](../../ROUTES.md) at the
repository root: every gateway proxy route and per-service endpoint, with
methods, ports and auth requirements, checked against the route definitions
in `services/*/src/api/routes/`.

There is no generated OpenAPI/AsyncAPI specification yet — the `openapi/` and
`asyncapi/` folders are placeholders. Rather than ship a hand-written spec
that drifts from the code, generate one from the route/validator definitions
when a client SDK is needed, and delete this note when you do.

Conventions that hold across services:

- All client traffic goes through the API gateway (`/api/...`); service
  ports are internal in production.
- Responses use a consistent envelope: `success`, `data`, `error`, and
  `metadata` with `requestId`/`correlationId` for log tracing.
- Auth is JWT bearer tokens from auth-service; roles are `customer`,
  `vendor`, `admin` and `super_admin` (`super_admin` satisfies `admin`).
  Catalog/inventory mutations are admin-only; service-to-service calls use
  a service key.
- Order and payment creation accept an `Idempotency-Key` header and are
  safe to retry with the same key.
