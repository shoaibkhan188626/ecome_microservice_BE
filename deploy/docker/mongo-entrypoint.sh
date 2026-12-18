#!/bin/bash
# Production MongoDB entrypoint: single-node replica set with internal
# keyfile authentication, so order transactions work with auth enabled.
# MONGO_REPLICA_KEY must be a base64 string of 6-1024 characters
# (generate: openssl rand -base64 756 | tr -d '\n').
set -euo pipefail

if [ -z "${MONGO_REPLICA_KEY:-}" ]; then
  echo "MONGO_REPLICA_KEY is required for the production replica set" >&2
  exit 1
fi

KEYFILE=/tmp/mongo-keyfile
printf '%s' "$MONGO_REPLICA_KEY" > "$KEYFILE"
chmod 400 "$KEYFILE"
chown mongodb:mongodb "$KEYFILE"

exec docker-entrypoint.sh mongod \
  --replSet rs0 \
  --bind_ip_all \
  --auth \
  --keyFile "$KEYFILE"
