# Development Guide

## Prerequisites

- Node.js 20
- pnpm 9.15.0 (`corepack enable`)
- Docker Desktop
- Git

## Local Orchestration

- From repo root: `docker compose up --build -d`
- Access RabbitMQ UI at http://localhost:15672 (credentials from `RABBITMQ_USER`/`RABBITMQ_PASS`, dev-only defaults in Compose)
- Grafana at http://localhost:3008, Prometheus at http://localhost:9090
- Production: `cp .env.example .env`, fill in real secrets, then `docker compose -f docker-compose.prod.yml up --build -d` (standalone file; only the gateway is published)

## Service Development

- Edit code in `services/<service>/src/**`
- Each service uses a configuration class extending BaseConfig from the common package
- Install from the repo root: `pnpm install --frozen-lockfile`
- Run tests: `pnpm test` from the root, or `pnpm --filter <service> test`
- For live development without Docker, export environment variables and run `pnpm --filter <service> dev` (or `pnpm dev` for all services incl. payment) (check each service's package.json)

## Adding a New Service

- Create `services/<new-service>` with standard layout:
  - `src/api/routes`
  - `src/api/controllers`
  - `src/domain/**`
  - `src/config/index.js` extending BaseConfig
  - `tests/**` and `vitest.config.js` with `include: ["tests/**/*.test.js"]`
- Integrate with API Gateway via service URL, and optionally RabbitMQ/Redis/Mongo

## Shared Code

- Use `packages/common` for reusable helpers, errors, middleware, and clients
- Prefer importing `@ecommerce/common` over duplicating logic
