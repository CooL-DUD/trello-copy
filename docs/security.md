# Security

This document maps the **OWASP Top 10 (2025)** to the project: what threatens a real-time
Trello clone and how each risk is mitigated in the code. File references point to the
implementation; most controls are covered by automated tests (see `docs/testing.md`).

## Threat model in one paragraph

Assets: user accounts, project data (tasks, comments), membership and roles. Actors: anonymous
internet users, authenticated users of *other* projects (the most realistic attacker — they have
a valid session), Viewers trying to write, and malicious websites targeting a signed-in user's
browser (CSRF/XSS). Trust boundaries: browser ↔ nginx ↔ API (REST + Socket.IO) ↔ PostgreSQL.

## A01 — Broken Access Control

| Threat | Mitigation |
| --- | --- |
| IDOR: reading/updating a task, comment, invitation of another project by guessing its id | All project resources are **nested under `/projects/:projectId`**; `requireProjectRole()` (`apps/api/src/middleware/project-access.ts`) checks membership on **every** route; services always query with **both** ids (`where: { id: taskId, projectId }`), so a foreign id yields 404. Tests: "IDOR", "foreign project" cases in `projects`, `board`, `comments`, `invitations` suites. |
| Discovering that a foreign project exists | Non-members get **404**, not 403 (ADR 0006). |
| Viewer performing writes | Role rank check (`VIEWER < MEMBER < OWNER`) per route → 403; UI hides controls, but the API is authoritative (E2E `viewer.spec.ts` sends a crafted PATCH → 403). |
| Editing/deleting someone else's comment | Author check in `comments.service.ts` → 403, even for the Owner. |
| Subscribing to another project's realtime events | `project:join` re-uses `findMembership()`; non-members get `NOT_FOUND`; removed members are evicted from the room immediately (`realtime/socket.ts`, tests in `realtime.test.ts`). |
| Writes on archived projects | Guard rejects non-read actions on archived projects (403). |
| Privilege escalation via mass assignment | Zod schemas whitelist fields (`role` cannot be set when creating a project; invitations allow only `MEMBER`/`VIEWER`; unknown keys are stripped). |
| Open redirect after login | `redirect` query param accepted only for in-app paths (`LoginView.vue`). |

## A02 — Security Misconfiguration

- **Helmet** on the API (CSP, HSTS, `X-Content-Type-Options`, frame protection, `x-powered-by` off);
  **nginx** adds CSP (`default-src 'self'`; `connect-src 'self' ws: wss:`), `Referrer-Policy`,
  `X-Content-Type-Options`, `Permissions-Policy` (`apps/web/nginx/security-headers.conf`).
- **CORS** allow-list from `CORS_ORIGINS` with credentials; unknown origins get no CORS headers (test).
- Environment validated at start-up with Zod (`config/env.ts`): app refuses to start with
  missing/short JWT secrets.
- Generic 500 responses — stack traces and internal messages are never sent to clients (`toAppError`, unit-tested).
- Containers run as **non-root** users; only nginx is exposed; healthchecks.
- Secrets only in `.env` (git-ignored); `.env.example` contains placeholders; Docker defaults are
  explicitly marked DEV-ONLY.

## A03 — Software Supply Chain Failures

- `package-lock.json` committed; CI installs with `npm ci`.
- **`npm run audit:ci`** (audit-ci) in CI fails the build on any **high/critical** advisory.
  One advisory is allow-listed with justification in `audit-ci.jsonc`:
  `GHSA-7589-6fvf-x4pw` (ReDoS in `effect` `Schema.TemplateLiteral`) is a transitive dependency
  of the Prisma CLI, which pins the version; `@prisma/config` does not use `TemplateLiteral` and
  only validates our own config file, so the vulnerable path is unreachable. Remaining moderate
  advisories are in test-only tooling (`@vue/test-utils` → js-beautify → glob/minimatch).
- **Dependabot** for npm and GitHub Actions; **CodeQL** (`security-extended`) on every PR and weekly.
- Minimal workflow permissions (`contents: read`).

## A04 — Cryptographic Failures

- Passwords hashed with **bcrypt** (cost 12 in production, configurable); plaintext never logged.
- JWTs signed with **HS256** using ≥ 32-character secrets; the algorithm is pinned on verification
  (`alg: none` / foreign-secret tokens rejected — unit tests in `tokens.test.ts`).
- Refresh tokens stored only as **SHA-256 hashes** — a database leak does not yield usable tokens.
- Cookies `HttpOnly`, `Secure` in production (`COOKIE_SECURE=true`), TLS terminated at the reverse proxy (HSTS).

## A05 — Injection

- **SQL injection**: Prisma parameterised queries everywhere; the few raw queries
  (`board.query.ts`, `stats.service.ts`, row locks) use tagged templates `Prisma.sql`, which bind
  every value as a parameter. User search text is additionally escaped for `LIKE` wildcards.
- **XSS**: Vue escapes all interpolations and the code never uses `v-html`; user text is
  sanitised server-side as defence in depth (`lib/sanitize.ts` strips tags/scripts/control
  characters; tested); strict CSP blocks inline scripts.
- Input validation with **Zod** on params, query and body for every endpoint and socket payload;
  body size limited to 100 KB.

## A06 — Insecure Design

- Authorization model designed up front (ADR 0006, role matrix) and enforced in one guard.
- **Optimistic locking** (`version`) prevents lost updates; moves run in transactions with
  row locks (ADR 0003) — concurrency covered by tests.
- Invitations only for already registered users, one pending invitation per user/project
  (partial unique index), the last Owner cannot be removed.
- Rate limiting on credential endpoints; refresh-token rotation with reuse detection.

## A07 — Authentication Failures

- Login/register **rate limit**: 10 attempts / 15 min per IP + email (`429`, tested).
- Same error message and timing for unknown email and wrong password (dummy bcrypt compare) — no
  user enumeration through login.
- Short-lived access token (15 min) + refresh token (7 days) with **rotation and reuse detection**:
  replaying a rotated token revokes the whole session family (tested).
- Logout revokes the refresh token; **password change revokes all other sessions** (tested).
- Password policy: 8–72 characters with letters and digits (72 = bcrypt limit).
- **CSRF**: `SameSite=Lax/Strict` cookies + Origin/Referer allow-list for all state-changing
  requests (ADR 0005, tested: foreign Origin → 403).

## A08 — Software or Data Integrity Failures

- Database integrity enforced by constraints: foreign keys with cascades, unique email, partial
  unique index for pending invitations, CHECK constraints (positions ≥ 0, version ≥ 1, hex colours).
- Versioned Prisma migrations applied with `migrate deploy`; schema drift checked during development.
- CI must be green before merge (lint, typecheck, unit/integration/E2E tests, Docker build, audit, CodeQL).

## A09 — Security Logging and Alerting Failures

- Structured JSON logs (**pino**) with a **request id** (`X-Request-Id`) returned in every error body
  for correlation.
- Sensitive data redacted from logs (cookies, `Authorization`, `Set-Cookie`).
- **Activity log** in the database: who created/moved/changed/deleted tasks, comments, roles and members.
- Failed authentication, CSRF rejections and rate-limit hits produce explicit error codes
  (`INVALID_CREDENTIALS`, `CSRF_REJECTED`, `RATE_LIMITED`) that can be alerted on.

## A10 — Mishandling of Exceptional Conditions

- Express 5 propagates async errors to a **single central error handler** with a unified format
  (`{ error: { code, message, details?, requestId } }`); unknown errors become a generic 500.
- Database errors mapped deliberately (unique violation → 409, missing record → 404).
- Transactions roll back on any error; optimistic UI on the client rolls back on failure.
- Graceful shutdown closes sockets and the DB pool; `/health` reports 503 when the DB is down.
- The client handles network loss (offline banner, reconnection, board re-sync) and expired
  sessions (silent refresh, then redirect to login).

## Residual risks / next steps

- Presence and rate limiting are in-memory (single instance) — use Redis when scaling out.
- Registration reveals whether an email is taken (409) and invitations need to find users by
  email — inherent to the requirements; mitigated by rate limiting.
- No 2FA / e-mail verification (out of scope for the course project).
