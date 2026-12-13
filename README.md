# Trello Copy

Real-time project management board (Trello clone) — capstone project for the
**Advanced Web Technologies** course (master's programme).

[![CI](https://github.com/CooL-DUD/trello-copy/actions/workflows/ci.yml/badge.svg)](https://github.com/CooL-DUD/trello-copy/actions/workflows/ci.yml)
[![CodeQL](https://github.com/CooL-DUD/trello-copy/actions/workflows/codeql.yml/badge.svg)](https://github.com/CooL-DUD/trello-copy/actions/workflows/codeql.yml)

![Board](docs/images/board.png)

## Features

- **Accounts** — registration, sign-in/out, profile, password change; JWT access + refresh
  tokens in httpOnly cookies with silent refresh, rotation and reuse detection; login rate limit;
  CSRF protection (SameSite + Origin check).
- **Projects & roles** — per-project roles **Owner / Member / Viewer** (no global admin);
  archive/restore, delete; member role changes and removal.
- **Invitations** — only registered users, by email; PENDING → accept / decline / revoke;
  real-time notification (bell + toast); no duplicates while pending or already a member.
- **Board** — columns (add, rename, reorder, delete), tasks with description, assignee, due date,
  priority and labels; **drag & drop** within and between columns persisted transactionally;
  overdue highlighting; task modal with comments (edit/delete own) and **history of changes**.
- **Consistency** — optimistic locking (`version`, **409 Conflict** with "load latest / keep mine"),
  **optimistic UI** with rollback.
- **Search & insights** — board filters (assignee, label, priority, overdue, text search),
  **My tasks** across projects with pagination, **project statistics** aggregated on the server.
- **Real time** — Socket.IO with cookie-authenticated handshake, project rooms with membership
  checks, live board updates, **presence**, offline indicator, reconnection and re-sync.
- **Quality** — OpenAPI/Swagger at `/api/docs`, unified error format, Zod validation everywhere,
  173 automated tests, CI with audit/CodeQL/E2E/Docker, one-command Docker deployment.

| Task modal | Statistics | Mobile |
| --- | --- | --- |
| ![Task modal](docs/images/task-modal.png) | ![Statistics](docs/images/statistics.png) | ![Mobile](docs/images/mobile.png) |

## Tech stack

| Layer    | Technology                                                                                 |
| -------- | ------------------------------------------------------------------------------------------ |
| Frontend | Vue 3, TypeScript, Vite, Pinia, Vue Router, vue-draggable-plus, socket.io-client           |
| Backend  | Node.js 22, Express 5, TypeScript, Socket.IO 4, Zod, Prisma 7 (pg adapter), pino, Helmet   |
| Database | PostgreSQL 16                                                                              |
| Testing  | Vitest, Supertest, @vue/test-utils, Playwright, k6                                         |
| Tooling  | npm workspaces, ESLint, Prettier, Docker Compose, nginx, GitHub Actions, CodeQL, Dependabot |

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
cp .env.example .env                # adjust POSTGRES_PORT/DATABASE_URL if 5432 is busy
npm install
npm run db:up                       # PostgreSQL 16 in Docker (also creates trello_test)
npm run db:migrate -w @trello/api   # apply migrations
npm run db:seed -w @trello/api      # demo accounts and board
npm run dev:api                     # http://localhost:3000  (Swagger: /api/docs)
npm run dev:web                     # http://localhost:5173
```

## Commands

| Command                               | Description                                                  |
| ------------------------------------- | ------------------------------------------------------------ |
| `npm run dev:api` / `npm run dev:web` | API (tsx watch) / SPA (Vite) in development mode             |
| `npm test`                            | unit + integration tests of both workspaces                  |
| `npm run test:e2e`                    | Playwright end-to-end tests (needs seeded DB)                |
| `npm run lint` / `npm run format:check` | ESLint / Prettier                                          |
| `npm run typecheck`                   | `tsc` / `vue-tsc` for all workspaces and E2E                 |
| `npm run build`                       | production builds                                            |
| `npm run audit:ci`                    | dependency audit (fails on high/critical)                    |
| `npm run db:migrate -w @trello/api`   | create/apply migrations (dev); `db:deploy` in production     |
| `npm run db:seed -w @trello/api`      | demo data; `db:seed:perf` — 1 500-task board for k6          |
| `npm run db:studio -w @trello/api`    | Prisma Studio                                                |
| `k6 run perf/k6/board-load.js`        | load test (see `docs/performance.md`)                        |

## Demo accounts

Created by the seed (automatically in Docker). Password for all accounts: **`Demo1234!`**

| Email               | Role in "Website Redesign"               |
| ------------------- | ---------------------------------------- |
| `owner@demo.dev`    | Owner                                    |
| `member@demo.dev`   | Member                                   |
| `viewer@demo.dev`   | Viewer                                   |
| `outsider@demo.dev` | not a member — has a pending invitation  |

The performance seed adds `perf0@demo.dev` … `perf5@demo.dev` (same password).

## Repository layout

```
apps/api      Express + Socket.IO backend (modules, Prisma schema, migrations, seeds, tests)
apps/web      Vue 3 SPA (views, components, Pinia stores, unit tests), Dockerfile + nginx
e2e/          Playwright scenarios
perf/         k6 script and measured results
docker/       Postgres init script
docs/         requirements, architecture, ADRs, API, testing, security, performance
```

## Documentation

| Document | Contents |
| --- | --- |
| [Requirements](docs/requirements.md) | stakeholders, roles, user stories with acceptance criteria, NFRs |
| [Architecture](docs/architecture.md) | context, component, deployment and ER diagrams (Mermaid), request flows |
| [ADRs](docs/adr/README.md) | 8 decisions with compared alternatives (monolith vs microservices, WebSocket vs SSE vs polling, JWT cookies vs localStorage, SQL vs NoSQL, …) |
| [API](docs/api.md) | endpoints, error format, request/response examples, Socket.IO events; live Swagger at `/api/docs` |
| [Testing](docs/testing.md) | test pyramid, how to run, coverage of "no rights / invalid data / conflict / foreign project" |
| [Security](docs/security.md) | OWASP Top 10 (2025) analysis |
| [Performance](docs/performance.md) | k6 methodology, before/after measurements |

## Use of an AI assistant

The project was developed with **Claude Code** (Anthropic) as a pair-programming assistant,
working under the student's direction from a detailed specification (stack, features, stages,
Git workflow and grading rubric).

- **What the assistant did:** proposed the architecture and wrote most of the code, tests,
  CI configuration and documentation stage by stage. Each stage went on its own feature branch,
  in small Conventional Commits, through a pull request with a green CI. The Docker stage ran in
  parallel in a separate git worktree.
- **How the result was verified:**
  - every commit passed lint, typecheck and the full test suite locally before pushing, and CI
    re-ran everything on each PR;
  - UI flows were checked in a real browser (Playwright screenshots, real mouse drag & drop,
    two simultaneous users for realtime, stopping the API to see the offline indicator);
  - performance numbers come from actual k6 runs, not estimates;
  - the Docker stack was started and exercised end to end (login through nginx, WebSocket upgrade).
- **Problems found and fixed during review**, visible in the history as separate `fix:` commits:
  - a type error in a test helper and a flaky lazy-import test that failed in CI;
  - a missing Prisma generate step in the E2E job;
  - a password hint that leaked into the field's accessible name (found by E2E);
  - a dependency (`apps/api/node_modules`) missing from the API Docker image.
- **Decisions requiring judgement** were recorded as ADRs rather than made silently. An example
  is the CSRF strategy (SameSite + Origin check instead of a token). The one accepted dependency
  advisory is justified in `docs/security.md` after checking the vulnerable code path.
- **Responsibility:** the student directed the work and is accountable for the result. The
  assistant's output is treated like code from a teammate: it is reviewed, tested and owned by the
  author.

## License

[MIT](LICENSE)
