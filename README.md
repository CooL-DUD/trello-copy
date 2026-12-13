# Trello Copy

Real-time project management board (Trello clone) built as a capstone project for the
**Advanced Web Technologies** course.

[![CI](https://github.com/CooL-DUD/trello-copy/actions/workflows/ci.yml/badge.svg)](https://github.com/CooL-DUD/trello-copy/actions/workflows/ci.yml)

> 🚧 Work in progress — the project is developed stage by stage via pull requests.

## Features (planned)

- Projects with per-project roles: **Owner**, **Member**, **Viewer**
- Invitations by email of registered users (accept / decline / revoke) with real-time notifications
- Kanban board: columns, tasks, drag & drop, labels, priorities, due dates, assignees
- Comments, activity log, optimistic locking (409 Conflict) and optimistic UI
- Filters, full-text search, "My tasks", project statistics
- Real-time collaboration via Socket.IO with presence and reconnection

## Tech stack

| Layer    | Technology                                                               |
| -------- | ------------------------------------------------------------------------ |
| Frontend | Vue 3, TypeScript, Vite, Pinia, Vue Router, vue-draggable-plus, Socket.IO |
| Backend  | Node.js 22, Express, TypeScript, Socket.IO, Zod, Prisma                  |
| Database | PostgreSQL 16                                                            |
| Testing  | Vitest, Supertest, Playwright                                            |
| Tooling  | npm workspaces, ESLint, Prettier, Docker Compose, GitHub Actions         |

## Repository layout

```
apps/
  api/     Express + Socket.IO backend
  web/     Vue 3 SPA
docker/    Docker helper files (Postgres init scripts)
docs/      Requirements, architecture, ADRs, testing, API docs
```

## Run with Docker

Requirements: Docker with Compose v2. No `.env` file is needed — every variable has a default.

```bash
docker compose up --build
```

Open **http://localhost:8080** and sign in with one of the [demo accounts](#demo-accounts)
(seeded automatically on start-up; set `SEED_DEMO_DATA=false` to skip).

| Service | Image                              | Notes                                                                       |
| ------- | ---------------------------------- | --------------------------------------------------------------------------- |
| `web`   | `nginx-unprivileged` + Vite bundle | port `8080`; serves the SPA, proxies `/api/` and `/socket.io/` (WebSocket) |
| `api`   | `node:22-alpine`, non-root         | runs `prisma migrate deploy` (+ seed) on start, then `node dist/index.js`  |
| `db`    | `postgres:16-alpine`               | host port `${POSTGRES_PORT:-5432}`, data in the `db-data` volume           |

Useful overrides (shell env or `.env`): `POSTGRES_PORT` (if 5432 is busy), `WEB_PORT`,
`JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` (the compose defaults are **dev-only**),
`DOCKER_CORS_ORIGINS` (browser origin(s) of the stack, default `http://localhost:8080`),
`SEED_DEMO_DATA`. Stop with `docker compose down` (add `-v` to drop the database volume).

## Quick start (development)

Requirements: Node.js 22+, npm 10+, Docker.

```bash
cp .env.example .env        # adjust if port 5432 is busy
npm install
npm run db:up               # starts PostgreSQL 16 in Docker
npm run db:migrate -w @trello/api   # apply migrations
npm run db:seed -w @trello/api      # demo data
npm run dev:api             # http://localhost:3000
npm run dev:web             # http://localhost:5173
```

## Scripts

| Command                | Description                            |
| ---------------------- | -------------------------------------- |
| `npm run lint`         | ESLint for the whole monorepo          |
| `npm run format:check` | Prettier check                         |
| `npm run typecheck`    | TypeScript checks in all workspaces    |
| `npm test`             | Unit / integration tests in workspaces |
| `npm run build`        | Production build of all workspaces     |

## Demo accounts

Created by `npm run db:seed -w @trello/api`. Password for all accounts: **`Demo1234!`**

| Email               | Role in "Website Redesign"               |
| ------------------- | ---------------------------------------- |
| `owner@demo.dev`    | Owner                                    |
| `member@demo.dev`   | Member                                   |
| `viewer@demo.dev`   | Viewer                                   |
| `outsider@demo.dev` | not a member — has a pending invitation |

## License

[MIT](LICENSE)
