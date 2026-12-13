# Architecture

Modular monolith (ADR 0008): a Vue 3 SPA talks to one Node.js process that serves the REST API
and Socket.IO; PostgreSQL is the single source of truth. Diagrams use Mermaid (rendered by GitHub).

## 1. System context

```mermaid
flowchart LR
  owner([Owner]) --> app
  member([Member]) --> app
  viewer([Viewer]) --> app
  app["Trello Copy<br/>(web app)"]
  app -- "SQL (Prisma, pg)" --> db[(PostgreSQL 16)]
  dev([Developer]) -- "git push / PR" --> gh["GitHub<br/>(Actions CI, CodeQL, Dependabot)"]
  gh -- "build & test" --> app
```

Users interact only through the browser. There are no external services at runtime (no email,
no third-party auth), which keeps the attack surface small.

## 2. Components

```mermaid
flowchart TB
  subgraph Browser["Browser — Vue 3 SPA (apps/web)"]
    views["Views & components<br/>(board, task modal, settings, stats…)"]
    router["Vue Router<br/>auth guards"]
    stores["Pinia stores<br/>auth · board (optimistic) · invitations · realtime · toasts"]
    client["API client<br/>fetch + auto refresh"]
    sock["socket.io-client"]
    views --> stores --> client
    stores --> sock
    router --> stores
  end

  subgraph API["Node.js 22 — Express 5 + Socket.IO (apps/api)"]
    mw["Middleware<br/>helmet · CORS · CSRF origin · pino · compression · rate limit"]
    auth["auth"]
    guard["requireAuth / requireProjectRole"]
    modules["Feature modules<br/>projects · invitations · board · comments · stats · my-tasks"]
    validate["Zod validation<br/>+ OpenAPI registry → /api/docs"]
    bus["Domain event bus<br/>(lib/events)"]
    rt["Realtime gateway<br/>rooms · presence · catch-up"]
    err["Central error handler"]
    mw --> auth & guard
    guard --> modules
    validate --> modules
    modules -- publish --> bus -- subscribe --> rt
    modules --> err
  end

  db[(PostgreSQL)]
  client -- "REST /api (JSON, httpOnly cookies)" --> mw
  sock <-- "WebSocket /socket.io (cookie handshake)" --> rt
  modules -- "Prisma / raw SQL (json_agg)" --> db
  rt -- "membership check" --> db
```

**Write path.** Every change goes through REST: validation → authorization → transaction
(positions, version check, activity log) → domain event → Socket.IO rooms. Sockets never write,
so all rules live in one place.

**Read path.** The board is assembled by PostgreSQL as one JSON document (see
`docs/performance.md`); the SPA keeps it in the `board` store and applies events incrementally.

**Optimistic UI.** The board store applies a change locally, sends the request and restores a
snapshot on error; on `409 VERSION_CONFLICT` it reloads the board or the task modal offers a merge choice.

### Real-time sequence (task move)

```mermaid
sequenceDiagram
  participant A as Alice (SPA)
  participant API as API (REST)
  participant DB as PostgreSQL
  participant RT as Socket.IO
  participant B as Bob (SPA)
  A->>A: move card locally (optimistic)
  A->>API: POST /projects/:id/tasks/:taskId/move {columnId, position, version}
  API->>DB: BEGIN, lock columns (FOR UPDATE), check version, shift positions, log activity, COMMIT
  API-->>A: 200 task (version+1)
  API->>RT: event task:moved
  RT-->>B: task:moved {task, fromColumnId}
  B->>B: upsert task in board store
  Note over A,API: on 409 → A restores snapshot and reloads the board
```

## 3. Deployment

```mermaid
flowchart LR
  user([Browser]) -- "http://host:8080" --> web
  subgraph compose["docker compose (one command)"]
    web["web<br/>nginx-unprivileged<br/>SPA + reverse proxy<br/>:8080"]
    api["api<br/>node:22-alpine (non-root)<br/>migrate deploy → node dist/index.js<br/>:3000"]
    db[("db<br/>postgres:16-alpine<br/>volume db-data")]
    web -- "/api/*, /socket.io/* (WS upgrade)" --> api
    api -- "5432" --> db
  end
```

- Health checks on all three containers; start order `db → api → web` waits for healthy.
- Same-origin deployment (nginx proxies the API), so cookies are first-party and `SameSite`
  protects against CSRF.
- CI (GitHub Actions): audit → lint → format → typecheck → unit/integration tests with a Postgres
  service → build; separate jobs for E2E (Playwright), Docker image build and CodeQL.

## 4. Data model (ER)

```mermaid
erDiagram
  USER ||--o{ PROJECT_MEMBER : "is member"
  PROJECT ||--o{ PROJECT_MEMBER : has
  USER ||--o{ REFRESH_TOKEN : owns
  PROJECT ||--o{ INVITATION : has
  USER ||--o{ INVITATION : "invitee / inviter"
  PROJECT ||--o{ COLUMN : has
  PROJECT ||--o{ LABEL : has
  COLUMN ||--o{ TASK : contains
  PROJECT ||--o{ TASK : owns
  USER |o--o{ TASK : "assignee"
  USER ||--o{ TASK : "created by"
  TASK ||--o{ TASK_LABEL : tagged
  LABEL ||--o{ TASK_LABEL : used
  TASK ||--o{ COMMENT : has
  USER ||--o{ COMMENT : writes
  PROJECT ||--o{ ACTIVITY_LOG : records
  TASK |o--o{ ACTIVITY_LOG : about
  USER ||--o{ ACTIVITY_LOG : actor

  USER {
    uuid id PK
    varchar email UK
    varchar name
    text password_hash
  }
  REFRESH_TOKEN {
    uuid id PK
    uuid user_id FK
    char64 token_hash UK
    uuid family_id
    timestamptz expires_at
    timestamptz revoked_at
  }
  PROJECT {
    uuid id PK
    varchar name
    varchar description
    timestamptz archived_at
  }
  PROJECT_MEMBER {
    uuid project_id PK
    uuid user_id PK
    enum role
  }
  INVITATION {
    uuid id PK
    uuid project_id FK
    uuid invitee_id FK
    uuid inviter_id FK
    enum role
    enum status
  }
  COLUMN {
    uuid id PK
    uuid project_id FK
    varchar title
    int position
    bool is_done
  }
  TASK {
    uuid id PK
    uuid project_id FK
    uuid column_id FK
    varchar title
    varchar description
    uuid assignee_id FK
    timestamptz due_date
    enum priority
    int position
    int version
    timestamptz completed_at
  }
  LABEL {
    uuid id PK
    uuid project_id FK
    varchar name
    varchar color
  }
  TASK_LABEL {
    uuid task_id PK
    uuid label_id PK
  }
  COMMENT {
    uuid id PK
    uuid task_id FK
    uuid author_id FK
    varchar body
  }
  ACTIVITY_LOG {
    uuid id PK
    uuid project_id FK
    uuid task_id FK
    uuid actor_id FK
    varchar action
    jsonb payload
  }
```

Key constraints and indexes (see `apps/api/prisma/schema.prisma` and migrations):

- Partial unique index: **one PENDING invitation per (project, invitee)**.
- CHECK: positions ≥ 0, version ≥ 1, label colour is hex.
- Indexes: `tasks(column_id, position)` (board order), `tasks(project_id)`,
  `tasks(assignee_id, due_date)` (My tasks), trigram GIN on `tasks.title/description` (search),
  `invitations(invitee_id, status)` (inbox), `activity_logs(project_id, created_at)` and
  `(task_id, created_at)`, `comments(task_id, created_at)`, `project_members(user_id)`.
- Cascades: deleting a project removes everything inside it; deleting a user unassigns tasks.

## 5. Source layout

```
apps/api/src
  app.ts, index.ts         Express app factory, HTTP + Socket.IO server, graceful shutdown
  config/                  Zod-validated environment
  db/                      Prisma client (pg driver adapter)
  lib/                     errors, logger, events bus, activity log, sanitisation, zod
  middleware/              auth, project-access guard, CSRF, rate limit, validate, error handler
  modules/<feature>/       *.schemas.ts (Zod + OpenAPI), *.service.ts, *.routes.ts
  realtime/                Socket.IO gateway, presence tracker
apps/api/prisma            schema, migrations, demo seed, perf seed
apps/web/src
  api/                     typed API client and endpoint wrappers
  stores/                  Pinia stores (auth, board, invitations, realtime, toasts)
  composables/             useAsync, useProject, useBoardRealtime
  components/              ui (states, modal, toasts), board, projects
  views/, layouts/, router/
e2e/                       Playwright scenarios
perf/                      k6 load test and results
```

Architectural decisions are recorded in [`docs/adr/`](adr/README.md).
