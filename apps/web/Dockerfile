# syntax=docker/dockerfile:1
# Build context: repository root (npm workspaces need the root package-lock.json).
#   docker build -f apps/web/Dockerfile .

# ---------- build: Vite production bundle ----------
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @trello/web --no-audit --no-fund
COPY tsconfig.base.json ./
COPY apps/web apps/web
RUN npm run build --workspace @trello/web

# ---------- runtime: unprivileged nginx (listens on 8080, runs as uid 101) ----------
FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY apps/web/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY apps/web/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=5 \
  CMD wget -qO- http://127.0.0.1:8080/nginx-health > /dev/null || exit 1
