# eCom_BE — Production-Grade E‑Commerce Microservices (Monorepo)

eCom_BE is a modular backend for e‑commerce built as independent Node.js microservices in a single repository. It is designed for scalability, resiliency, and developer productivity with clear boundaries between domains, shared tooling, and Docker‑based orchestration.

## Features

- Microservices for Auth, Catalog, Inventory, Cart, Orders, Payments, Notifications
- API Gateway as a single entrypoint with routing and cross‑cutting concerns
- Asynchronous messaging via RabbitMQ
- MongoDB for persistence, Redis for caching/sessions
- Shared common package for utilities, errors, helpers, and base configs
- Standardized testing with Vitest in each service
- Docker Compose for local development and production
- pnpm 9.15.0 workspaces (Node.js 20) with a frozen lockfile; GitHub Actions CI

## Architecture

- High‑level architecture explained in [ARCHITECTURE.md](ARCHITECTURE.md)
- Communication patterns:
  - HTTP via API Gateway for synchronous calls
  - RabbitMQ for event‑driven, asynchronous flows
- Per‑service databases for loose coupling

## Repository Structure

- services/api-gateway — gateway and proxy middleware
- services/auth-service — authentication, tokens, profiles
- services/catalog-service — products, categories, search
- services/inventory-service — stock and availability
- services/cart-service — cart operations and totals
- services/order-service — order lifecycle, events
- services/payment-service — Razorpay/Stripe payments
- services/notification-service — email/SMS/push notifications
- packages/common — shared utilities and base config
- docs/ — development, testing, configuration, events, security

## Quick Start

Prerequisites: Node.js 20, pnpm 9.15.0 (`corepack enable` picks it up from
`packageManager`), and Docker with Compose v2 for the container flow.

### With Docker Compose (development)

1. Install and start Docker
2. From repo root: `docker compose up --build -d` (or `pnpm docker:up` after a build)
3. Services (all bound to 127.0.0.1 in development; metrics = port + 1000):
   - API Gateway: http://localhost:3000
   - Auth: http://localhost:3001
   - Catalog: http://localhost:3002
   - Inventory: http://localhost:3003
   - Cart: http://localhost:3004
   - Order: http://localhost:3005
   - Payment: http://localhost:3006
   - Notification: http://localhost:3007
4. Infrastructure (127.0.0.1 only):
   - MongoDB: 27017
   - Redis: 6379
   - RabbitMQ: 5672 (AMQP), 15672 (management UI)
   - Prometheus: http://localhost:9090
   - Grafana: http://localhost:3008 (3001 belongs to auth-service)

Development Compose uses clearly-labelled dev-only default credentials so
the stack runs with zero setup. Never use it in production.

### Production (Docker Compose)

```bash
cp .env.example .env   # fill in real secrets; .env stays out of git/images
docker compose -f docker-compose.prod.yml up --build -d
# or: pnpm docker:prod:up
```

`docker-compose.prod.yml` is standalone (do not combine it with the dev
file). It has no default secrets — Compose aborts if a required variable is
unset — and publishes only the API gateway (`GATEWAY_PORT`, default 3000).
MongoDB, Redis, RabbitMQ, Prometheus, Grafana and all service/metrics ports
stay on internal container networks. Terminate TLS at a reverse proxy in
front of the gateway and set `ALLOWED_ORIGINS` to your frontend origin(s).

### Without Docker

```bash
pnpm install --frozen-lockfile
pnpm infra        # MongoDB, Redis, RabbitMQ via Compose
pnpm dev          # all services incl. payment, via concurrently
```

Set required env vars per service (see `.env.example`).

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs on pushes to `main` and on
pull requests: frozen-lockfile pnpm install, lint, format check, tests,
validation of both Compose files, and a Docker build for every service.

## Configuration

- Services extend BaseConfig from `@ecommerce/common`
- Copy [.env.example](.env.example) to `.env`; Compose interpolates it into [docker-compose.yml](docker-compose.yml) / [docker-compose.prod.yml](docker-compose.prod.yml)
- Detailed guidance in [docs/CONFIG.md](docs/CONFIG.md)

## Development

- Workflow and conventions in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)
- Code lives under `src/**` per service; tests in `tests/**`
- Prefer importing shared logic from `@ecommerce/common`

## Testing

- Runner: Vitest per service and common package
- Tests in `tests/**/*.test.js`
- Usage and patterns in [docs/TESTING.md](docs/TESTING.md)

## Events & Messaging

- Event conventions and payload examples in [docs/EVENTS.md](docs/EVENTS.md)
- RabbitMQ management UI (development only): http://localhost:15672 — credentials come from `RABBITMQ_USER` / `RABBITMQ_PASS` in `.env` (dev-only defaults in Compose); it is not published in production

## Security

- JWT for auth; do not commit secrets — `.env` is git-ignored and excluded from Docker images
- Production Compose requires real secrets (no defaults), publishes only the gateway, and runs services non-root with read-only filesystems, dropped capabilities and `no-new-privileges`
- Rate limiting and validation recommended at gateway/services
- Details in [docs/SECURITY.md](docs/SECURITY.md)

## Service READMEs

- API Gateway: [services/api-gateway/README.md](services/api-gateway/README.md)
- Auth: [services/auth-service/README.md](services/auth-service/README.md)
- Catalog: [services/catalog-service/README.md](services/catalog-service/README.md)
- Inventory: [services/inventory-service/README.md](services/inventory-service/README.md)
- Cart: [services/cart-service/README.md](services/cart-service/README.md)
- Order: [services/order-service/README.md](services/order-service/README.md)
- Payment: [services/payment-service/README.md](services/payment-service/README.md)
- Notification: [services/notification-service/README.md](services/notification-service/README.md)

## License

- MIT
