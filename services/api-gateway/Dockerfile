# syntax=docker/dockerfile:1
# api-gateway — build from the monorepo root:
#   docker build -f services/api-gateway/Dockerfile .
# (docker-compose.yml / docker-compose.prod.yml already set this context.)
#
# pnpm workspace notes:
# - Every workspace package.json is copied before install so the frozen
#   lockfile's importers match exactly; only this service's production
#   dependency subtree (--filter api-gateway...) is installed.
# - --ignore-scripts: no production dependency needs a build script
#   (lockfile has no requiresBuild entries; auth uses bcryptjs, not the
#   native bcrypt package), and it keeps the root husky `prepare` script
#   out of the image build.
# - No .env files are copied (see .dockerignore); configuration is
#   injected at runtime by Compose / the orchestrator.

FROM node:20.19.6-alpine AS deps
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
COPY packages/common/package.json ./packages/common/package.json
COPY packages/testing/package.json ./packages/testing/package.json
COPY services/api-gateway/package.json ./services/api-gateway/package.json
COPY services/auth-service/package.json ./services/auth-service/package.json
COPY services/catalog-service/package.json ./services/catalog-service/package.json
COPY services/inventory-service/package.json ./services/inventory-service/package.json
COPY services/cart-service/package.json ./services/cart-service/package.json
COPY services/order-service/package.json ./services/order-service/package.json
COPY services/payment-service/package.json ./services/payment-service/package.json
COPY services/notification-service/package.json ./services/notification-service/package.json
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --prod --ignore-scripts --filter api-gateway...

FROM deps AS build
# Only the shared package and this service's source enter the image.
COPY packages/common/src ./packages/common/src
COPY services/api-gateway/src ./services/api-gateway/src
COPY services/api-gateway/index.js ./services/api-gateway/index.js

FROM node:20.19.6-alpine AS runtime
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app
# node_modules contains relative pnpm symlinks into /app/node_modules/.pnpm
# and ../../packages/common, so copying the tree as-is stays valid.
COPY --from=build --chown=node:node /app ./
RUN mkdir -p /app/services/api-gateway/logs && chown node:node /app/services/api-gateway/logs
WORKDIR /app/services/api-gateway
USER node
EXPOSE 3000 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "index.js"]
