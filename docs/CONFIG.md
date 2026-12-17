# Configuration Guide

## BaseConfig Pattern

- Services extend `BaseConfig` from `@ecommerce/common`
- Each service defines `getRequiredEnvVars()` and reads env securely

## Environment Variables

- Copy `.env.example` to `.env`; `docker-compose.yml` (development, dev-only defaults, ports bound to 127.0.0.1) and `docker-compose.prod.yml` (production, required secrets with no defaults, only the gateway published) interpolate it
- Service ports: gateway 3000, auth 3001, catalog 3002, inventory 3003, cart 3004, order 3005, payment 3006, notification 3007; metrics = port + 1000; Grafana 3008 in development
- Auth Service:
  - `PORT`, `MONGODB_URI`, `REDIS_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`
- API Gateway:
  - `PORT`, `REDIS_URL`, `RABBITMQ_URL`, downstream service URLs
- Catalog Service:
  - `PORT`, `MONGODB_URI`, `REDIS_URL`, `JWT_SECRET`, `SERVICE_API_KEY`
- Inventory Service:
  - `PORT`, `MONGODB_URI`, `REDIS_URL`, `JWT_SECRET`, `SERVICE_API_KEY`
- Cart Service:
  - `PORT`, `MONGODB_URI`, `REDIS_URL`, `JWT_SECRET`, `SERVICE_API_KEY`, `CATALOG_SERVICE_URL`, `INVENTORY_SERVICE_URL`
- Order Service:
  - `PORT`, `MONGODB_URI`, `REDIS_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `SERVICE_API_KEY`, downstream service URLs (incl. `PAYMENT_SERVICE_URL`)
- Payment Service:
  - `PORT`, `MONGODB_URI`, `REDIS_URL`, `RABBITMQ_URL`, `JWT_SECRET`, `SERVICE_API_KEY`, `RAZORPAY_*`, optional `STRIPE_*`, `PAYMENT_MOCK_MODE` (explicit opt-in, ignored in production)
- Notification Service:
  - `PORT`, `MONGODB_URI`, `RABBITMQ_URL`, `JWT_SECRET`, `SMTP_*`, `EMAIL_FROM`, `ADMIN_EMAIL`
- All services: `ALLOWED_ORIGINS` (comma-separated CORS allowlist; unset fails closed in production)

## Secrets

- Use environment variables; do not commit secrets
- In production, use a secrets manager (e.g., Vault, AWS Secrets Manager); `docker-compose.prod.yml` aborts if a required secret is unset
- No fallback secrets in code: protected routes fail closed when
  `JWT_SECRET`/`SERVICE_API_KEY` are missing (dummy values only under
  `NODE_ENV=test`). Internal calls send `X-Service-Api-Key`; the gateway
  strips that header from public traffic.
- In production, use a secrets manager (e.g., Vault, AWS Secrets Manager)

## Logging

- `createLogger` from common package standardizes structured logging
- Services can set `logLevel` and `isProduction` flags in config
