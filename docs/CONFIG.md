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
  - `PORT`, `MONGODB_URI`, `REDIS_URL`
- Inventory Service:
  - `PORT`, `MONGODB_URI`, `REDIS_URL`
- Cart Service:
  - `PORT`, `MONGODB_URI`, `REDIS_URL`, `CATALOG_SERVICE_URL`, `INVENTORY_SERVICE_URL`
- Order Service:
  - `PORT`, `MONGODB_URI`, `REDIS_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, downstream service URLs
- Payment Service:
  - `PORT`, `MONGODB_URI`, `REDIS_URL`, `RABBITMQ_URL`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, optional `STRIPE_*`
- Notification Service:
  - `PORT`, `MONGODB_URI`, `RABBITMQ_URL`, `SMTP_*`, `EMAIL_FROM`, `ADMIN_EMAIL`

## Secrets

- Use environment variables; do not commit secrets
- In production, use a secrets manager (e.g., Vault, AWS Secrets Manager); `docker-compose.prod.yml` aborts if a required secret is unset

## Logging

- `createLogger` from common package standardizes structured logging
- Services can set `logLevel` and `isProduction` flags in config
