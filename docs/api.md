# API

- Base URL: `/api` (dev: `http://localhost:3000/api`, Docker: `http://localhost:8080/api`)
- Interactive documentation (generated from the Zod schemas): **`/api/docs`**, raw OpenAPI 3.0:
  `/api/docs/openapi.json`
- Format: JSON. Authentication: httpOnly cookies set by `/auth/login` / `/auth/register`.
- State-changing requests from browsers must come from an allowed `Origin` (CSRF protection).
- Realtime: Socket.IO at `/socket.io` (see below).

## Errors

Every non-2xx response has the same shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [{ "location": "body", "path": "email", "message": "Invalid email address" }],
    "requestId": "6f0b1c1e-6d0e-4a7b-9a8e-3a3c9b1c2d4e"
  }
}
```

| Status | `code` | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR`, `INVALID_JSON`, `INVALID_CREDENTIALS` (password change) | bad input |
| 401 | `UNAUTHORIZED`, `INVALID_CREDENTIALS` | no/expired session, wrong login |
| 403 | `FORBIDDEN`, `CSRF_REJECTED` | insufficient role, archived project, foreign Origin |
| 404 | `NOT_FOUND` | missing resource **or a project you are not a member of** |
| 409 | `CONFLICT`, `VERSION_CONFLICT` | duplicates, last owner, non-empty column, stale `version` |
| 413 | `PAYLOAD_TOO_LARGE` | body > 100 KB |
| 429 | `RATE_LIMITED` | too many login/register attempts |
| 500 | `INTERNAL_ERROR` | unexpected (details never exposed) |

## Endpoints

| Method & path | Role | Description |
| --- | --- | --- |
| `POST /auth/register` · `POST /auth/login` | — | sign up / sign in (sets cookies) |
| `POST /auth/refresh` · `POST /auth/logout` | — | rotate tokens / sign out |
| `GET /auth/me` · `PATCH /auth/me` · `POST /auth/change-password` | user | profile |
| `GET /projects?archived=` · `POST /projects` | user | my projects / create |
| `GET·PATCH·DELETE /projects/:projectId` | Viewer / Owner / Owner | details, rename/archive, delete |
| `GET /projects/:projectId/members` | Viewer | members |
| `PATCH·DELETE /projects/:projectId/members/:userId` | Owner (self-leave: any) | change role, remove |
| `GET·POST /projects/:projectId/invitations` · `DELETE …/:invitationId` | Owner | list, invite, revoke |
| `GET /invitations` · `POST /invitations/:id/accept` · `…/decline` | invitee | inbox |
| `GET /projects/:projectId/board?q&assigneeId&labelId&priority&overdue&limit` | Viewer | board |
| `GET /projects/:projectId/columns/:columnId/tasks?offset&limit` | Viewer | more tasks of a column |
| `POST /projects/:projectId/columns` · `PATCH·DELETE …/:columnId` · `POST …/:columnId/move` | Member | columns |
| `GET·POST /projects/:projectId/labels` · `PATCH·DELETE …/:labelId` | Viewer / Member | labels |
| `POST /projects/:projectId/tasks` · `GET·PATCH·DELETE …/:taskId` · `POST …/:taskId/move` | Member (GET: Viewer) | tasks |
| `GET /projects/:projectId/tasks/:taskId/activity` · `GET /projects/:projectId/activity` | Viewer | history |
| `GET·POST /projects/:projectId/tasks/:taskId/comments` · `PATCH·DELETE …/:commentId` | Viewer / Member (own) | comments |
| `GET /projects/:projectId/stats` | Viewer | statistics |
| `GET /me/tasks?page&pageSize&status&sort&q&priority` | user | my tasks |
| `GET /health` (also `/api/health`) | — | liveness + DB check |

## Examples

### Sign in

```http
POST /api/auth/login
Content-Type: application/json

{ "email": "owner@demo.dev", "password": "Demo1234!" }
```

```http
HTTP/1.1 200 OK
Set-Cookie: access_token=eyJ…; Path=/; HttpOnly; SameSite=Lax
Set-Cookie: refresh_token=eyJ…; Path=/api/auth; HttpOnly; SameSite=Strict

{ "user": { "id": "0d9c…", "email": "owner@demo.dev", "name": "Olivia Owner", "createdAt": "2026-12-13T10:33:29.078Z" } }
```

```bash
curl -c jar.txt -H 'Content-Type: application/json' \
  -d '{"email":"owner@demo.dev","password":"Demo1234!"}' http://localhost:3000/api/auth/login
curl -b jar.txt http://localhost:3000/api/projects
```

### Create a task

```http
POST /api/projects/6f14…/tasks
Content-Type: application/json

{
  "columnId": "a1b2…",
  "title": "Write release notes",
  "description": "Summarise changes for v1.0",
  "assigneeId": "0d9c…",
  "dueDate": "2026-12-20",
  "priority": "HIGH",
  "labelIds": ["5e6f…"]
}
```

```json
{
  "task": {
    "id": "9c3d…", "projectId": "6f14…", "columnId": "a1b2…",
    "title": "Write release notes", "description": "Summarise changes for v1.0",
    "position": 3, "priority": "HIGH", "dueDate": "2026-12-20T00:00:00.000Z",
    "isOverdue": false, "completedAt": null,
    "assignee": { "id": "0d9c…", "name": "Olivia Owner" },
    "labelIds": ["5e6f…"], "commentCount": 0, "version": 1,
    "createdBy": { "id": "0d9c…", "name": "Olivia Owner" },
    "createdAt": "2026-12-13T12:00:00.000Z", "updatedAt": "2026-12-13T12:00:00.000Z"
  }
}
```

### Move a task (transactional, optimistic locking)

```http
POST /api/projects/6f14…/tasks/9c3d…/move
Content-Type: application/json

{ "columnId": "b2c3…", "position": 0, "version": 1 }
```

`200` → the task with `version: 2`. If someone changed the task after you loaded it:

```http
HTTP/1.1 409 Conflict

{
  "error": {
    "code": "VERSION_CONFLICT",
    "message": "The resource was modified by someone else. Reload it and try again.",
    "details": { "currentVersion": 2, "task": { "id": "9c3d…", "title": "…", "version": 2 } },
    "requestId": "…"
  }
}
```

### Invite a member

```http
POST /api/projects/6f14…/invitations
Content-Type: application/json

{ "email": "member@demo.dev", "role": "VIEWER" }
```

`201` with the invitation (`status: "PENDING"`); `404` if no account has this email; `409` if
the user is already a member or already has a pending invitation. The invitee receives
`invitation:created` over Socket.IO.

### Viewer tries to edit

```http
PATCH /api/projects/6f14…/tasks/9c3d…
{ "version": 2, "title": "hacked" }
```

```json
{ "error": { "code": "FORBIDDEN", "message": "This action requires the member role or higher", "requestId": "…" } }
```

### Board filters and My tasks

```http
GET /api/projects/6f14…/board?q=login&priority=HIGH&overdue=true
GET /api/me/tasks?status=open&sort=dueDate&page=2&pageSize=20
```

```json
{ "items": [ { "id": "…", "title": "…", "project": { "id": "…", "name": "Website Redesign" }, "column": { "id": "…", "title": "To Do" } } ],
  "page": 2, "pageSize": 20, "total": 47, "totalPages": 3 }
```

### Statistics

```http
GET /api/projects/6f14…/stats
```

```json
{
  "stats": {
    "totals": { "total": 8, "open": 7, "done": 1, "overdue": 2, "completedLastWeek": 1 },
    "byStatus": [{ "columnId": "…", "title": "To Do", "isDone": false, "count": 2 }],
    "byAssignee": [{ "assignee": { "id": "…", "name": "Max Member" }, "total": 3, "open": 2, "overdue": 0 }],
    "byPriority": [{ "priority": "HIGH", "count": 2 }],
    "completedPerDay": [{ "date": "2026-12-11", "count": 1 }],
    "overdueTasks": [{ "id": "…", "title": "Collect requirements", "dueDate": "2026-12-11T…", "assignee": null }]
  }
}
```

## Socket.IO

Connect to the same origin with credentials (cookie auth):

```js
const socket = io({ withCredentials: true });
socket.emitWithAck('project:join', { projectId, since: lastEventAt });
// → { ok: true, role: 'MEMBER', presence: [{ id, name }], missed: 3, serverTime }
// → { ok: false, error: 'NOT_FOUND' }   (not a member)
socket.on('task:moved', ({ data, actorId, at }) => { /* data: { task, fromColumnId } */ });
```

| Client → server | Payload |
| --- | --- |
| `project:join` (ack) | `{ projectId, since? }` |
| `project:leave` | `{ projectId }` |

| Server → client | Room | `data` |
| --- | --- | --- |
| `task:created` · `task:updated` | project | task summary |
| `task:moved` | project | `{ task, fromColumnId }` |
| `task:deleted` | project | `{ taskId, columnId }` |
| `column:created` · `column:updated` · `column:moved` · `column:deleted` | project | column / `{ columnId, columns }` / `{ columnId }` |
| `label:created` · `label:updated` · `label:deleted` | project | label / `{ labelId }` |
| `comment:created` · `comment:updated` · `comment:deleted` | project | comment / `{ taskId, commentId }` |
| `member:joined` · `member:role_changed` · `member:removed` | project + user | membership change |
| `project:updated` · `project:deleted` | project | project |
| `invitation:created` · `invitation:revoked` · `invitation:updated` | user (+ project) | invitation |
| `presence:update` | project | `{ projectId, users: [{ id, name }] }` |
