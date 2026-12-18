# Operations Runbook

Day-to-day operation of the single-store e-commerce backend. Commands assume
the production Compose file; substitute `docker-compose.yml` for development.

## Health checks

```bash
docker compose -f docker-compose.prod.yml ps
pnpm smoke:health          # all 8 services, development ports
curl -f http://127.0.0.1:3000/health
```

Every service also exposes Prometheus metrics on its port + 1000 inside the
container network (gateway 4000, auth 4001, and so on). Grafana and
Prometheus are never published in production; reach them through an SSH
tunnel or an authenticated reverse proxy.

## Logs

```bash
docker compose -f docker-compose.prod.yml logs -f --tail=200 api-gateway
docker compose -f docker-compose.prod.yml logs --since=30m order-service payment-service
```

Logs are JSON, capped at 10 MB x 3 files per container. Every response
carries a `requestId` and `correlationId`; grep the logs for those IDs to
follow one request across services.

## Backup and restore (MongoDB)

MongoDB runs as a single-node replica set (`rs0`) in both Compose files so
order transactions work. Back up with `mongodump` against the container:

```bash
# Backup (production; credentials from your .env)
docker compose -f docker-compose.prod.yml exec -T mongodb \
  mongodump -u "$MONGO_ROOT_USER" -p "$MONGO_ROOT_PASSWORD" \
  --authenticationDatabase admin --archive --gzip > backup-$(date +%F).archive.gz

# Restore into a fresh stack
docker compose -f docker-compose.prod.yml exec -T mongodb \
  mongorestore -u "$MONGO_ROOT_USER" -p "$MONGO_ROOT_PASSWORD" \
  --authenticationDatabase admin --archive --gzip --drop < backup-YYYY-MM-DD.archive.gz
```

Test restores on a throwaway stack before you need them. Redis holds carts
and sessions only; RabbitMQ holds in-flight events. Neither is a system of
record, but losing RabbitMQ messages can drop notifications, so drain queues
before planned downtime.

## Common incidents

### A service is unhealthy

1. `docker compose ps` — is it restarting or just slow to become healthy?
2. `docker compose logs --tail=200 <service>` — config validation errors are
   printed at startup and name the missing/invalid variable.
3. Check dependencies: MongoDB must report a writable primary
   (`db.hello().isWritablePrimary`), Redis and RabbitMQ must be healthy
   before application services start.

### Orders fail with transaction errors

Transactions need the replica set. Confirm MongoDB is primary (above) and
that service `MONGODB_URI` values include `replicaSet=rs0` in production.
A standalone MongoDB will pass health checks but reject every order.

### Payments fail at the provider

- `PAYMENT_MOCK_MODE=true` is development-only and ignored in production;
  explicit mock mode simulates provider calls and must never be used with
  real orders.
- With real credentials, check the provider dashboard first, then
  payment-service logs. A payment that is created but never captured leaves
  the order `pending` with stock reserved; cancelling the order releases
  the reservation.
- Webhook signature failures are logged by payment-service; verify the
  webhook secret matches the provider dashboard after any rotation.

### Stock looks wrong

Inventory keeps an append-only stock-movement audit trail. Compare the
movement history for the SKU (`GET /api/inventory/:productId/movements`, admin)
against orders before adjusting. Manual adjustments go through
`POST /api/inventory/adjust` (admin) so they are recorded too.

## Secret rotation

1. Update the value in `.env` (never commit `.env`).
2. Recreate only the affected services:
   `docker compose -f docker-compose.prod.yml up -d <service>`.
3. Rotating `MONGO_ROOT_PASSWORD` also requires updating the user inside
   MongoDB (`db.changeUserPassword`) before recreating services, or they
   will fail to connect. Rotating `MONGO_REPLICA_KEY` requires recreating
   the MongoDB container; the keyfile is regenerated at startup.
4. Rotating JWT secrets invalidates existing sessions; expect users to log
   in again.

## Scaling notes

- Application services are stateless; scale with
  `docker compose up -d --scale catalog-service=3` behind the gateway, or
  move to your orchestrator of choice using the same images.
- MongoDB single-node replica set is for correctness (transactions), not
  high availability. For production HA use a managed MongoDB replica set or
  a real multi-node deployment and point `MONGODB_URI` at it.
- Watch RabbitMQ queue depth and consumer lag in Grafana before scaling
  notification/order workers.
