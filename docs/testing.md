# Testing

**173 automated tests**: 66 unit, 103 integration (API + real PostgreSQL), 2 end-to-end
(Playwright) + a k6 load test. All of them run in GitHub Actions on every pull request.

| Level | Tool | Count | Where | Runs against |
| --- | --- | ---: | --- | --- |
| Unit — API | Vitest | 32 | `apps/api/src/**/*.test.ts` | pure functions / middleware |
| Integration — API | Vitest + Supertest + socket.io-client | 103 | `apps/api/tests/integration` | real Express app, real Socket.IO server, PostgreSQL test DB |
| Unit / component — Web | Vitest + @vue/test-utils + jsdom | 34 | `apps/web/src/**/*.test.ts` | components, stores, router, API client (fetch mocked) |
| End-to-end | Playwright (Chromium) | 2 | `e2e/` | API + Vite dev servers, seeded DB |
| Load | k6 | 1 script | `perf/k6/` | production build, see [performance.md](performance.md) |

## How to run

```bash
npm run db:up                         # PostgreSQL in Docker (creates trello and trello_test DBs)
npm test                              # all unit + integration tests (API and web)
npm test -w @trello/api               # API only (migrates trello_test automatically)
npm test -w @trello/web               # web only
npx vitest run --coverage --root apps/api   # coverage report (v8)

npm run db:seed -w @trello/api        # E2E needs the demo accounts
npx playwright install chromium
npm run test:e2e                      # starts API + web dev servers itself
```

Integration tests use `TEST_DATABASE_URL` (default `trello_test`). The global setup applies
migrations and **refuses to run against a database whose name does not contain "test"**; tables
are truncated between tests. Test files run sequentially because they share the database.

## What is covered

### Required categories

| Category | Examples |
| --- | --- |
| **No permission (403)** | Viewer creates/updates/moves/deletes a task; Member/Viewer edits project, changes roles, invites; Owner edits someone else's comment; E2E: crafted PATCH as Viewer |
| **Invalid data (400)** | register with bad email/short password; empty project/task names; unknown priority/role; foreign assignee/column/labels; bad pagination; malformed JSON; invalid filter values |
| **Version conflict (409)** | stale `version` on PATCH and move; two concurrent PATCHes → exactly one 200 and one 409; UI store rolls back and reloads |
| **Foreign project (404 / IDOR)** | outsider reads/edits/deletes a project; task, comment and invitation ids of another project; stats and board of a foreign project; Socket.IO subscription to a foreign room; events never leak to non-members |

### By area

- **Auth** (`auth.test.ts`, `tokens.test.ts`, `auth.schemas.test.ts`): cookie flags, bcrypt hash,
  duplicate email, generic login error, refresh rotation, **refresh-token reuse detection**,
  logout, password change signs out other sessions, **rate limit 429**, **CSRF foreign Origin 403**,
  `alg: none` and foreign-secret tokens rejected.
- **Projects / members / invitations**: default columns, archive read-only, last-owner protection,
  member removal unassigns tasks, invitation lifecycle and duplicates (partial unique index).
- **Board**: dense positions after moves within/between columns, clamping, `completedAt`,
  **concurrent moves keep positions consistent**, column CRUD/reorder/force delete, labels.
- **Comments, search, My tasks, stats**: author-only edit, filters and search, pagination, aggregates.
- **Realtime**: handshake auth, room authorization, event fan-out, presence, invitee notification,
  eviction of removed members, missed-changes count after reconnect.
- **Core**: unified error format, request ids, Helmet headers, CORS allow-list, OpenAPI document,
  DB constraints, XSS sanitisation.
- **Web**: API client (silent refresh single-flight, session expiry, error mapping), optimistic
  board store with rollback and 409 handling, router guards, login/projects/settings views,
  task card, UI state components (a11y roles).
- **E2E**: (1) register → create project → invite → real-time notification → accept → create task
  → live update for the other user → **mouse drag & drop** → persisted after reload → comment →
  history; (2) Viewer sees the board read-only and the API rejects a crafted write.

## CI

`.github/workflows/ci.yml`:

1. **Lint, typecheck, test, build** — `npm ci`, `audit-ci` (fails on high/critical advisories),
   ESLint, Prettier, `tsc`/`vue-tsc` (+ E2E sources), Vitest with a Postgres 16 service, builds.
2. **E2E (Playwright)** — own Postgres service, migrations + seed, Playwright; HTML report
   uploaded as an artifact on failure.
3. **Docker images** — `docker compose config` and `docker compose build`.

Plus `.github/workflows/codeql.yml` (static analysis, `security-extended`).
