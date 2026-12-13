# syntax=docker/dockerfile:1
# Build context: repository root (npm workspaces need the root package-lock.json).
#   docker build -f apps/api/Dockerfile .

ARG NODE_VERSION=22-alpine

# ---------- deps: install API workspace dependencies ----------
FROM node:${NODE_VERSION} AS deps
WORKDIR /app
# Toolchain for native modules (bcrypt) in case no prebuilt binary matches the platform.
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @trello/api --no-audit --no-fund

# ---------- build: prisma generate + tsc ----------
FROM deps AS build
COPY tsconfig.base.json ./
COPY apps/api apps/api
RUN npm run build --workspace @trello/api

# ---------- runtime ----------
FROM node:${NODE_VERSION} AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    CHECKPOINT_DISABLE=1 \
    PRISMA_HIDE_UPDATE_MESSAGE=1 \
    NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /app

# node_modules of the API workspace: production deps plus the prisma CLI and tsx,
# which are needed at runtime for `prisma migrate deploy` and the optional demo seed.
COPY --from=build --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
# Workspace-local (non-hoisted) packages, e.g. cookie@2 while the root has cookie@0.x.
COPY --from=build --chown=node:node /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build --chown=node:node /app/apps/api/package.json /app/apps/api/prisma.config.ts ./apps/api/
COPY --from=build --chown=node:node /app/apps/api/prisma ./apps/api/prisma
COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
# Sources + generated client are used only by the seed script (run with tsx).
COPY --from=build --chown=node:node /app/apps/api/src ./apps/api/src
COPY --chmod=755 apps/api/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

WORKDIR /app/apps/api
USER node
EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --retries=5 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" > /dev/null || exit 1

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "dist/index.js"]
