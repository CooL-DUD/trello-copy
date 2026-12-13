# Requirements

## 1. Purpose

A web application for small teams to plan and track work on Kanban boards **in real time**:
several people edit the same board simultaneously and see each other's changes and presence
instantly. Built as the capstone project of the *Advanced Web Technologies* course.

## 2. Stakeholders

| Stakeholder              | Interest                                                                 |
| ------------------------ | ------------------------------------------------------------------------ |
| Project owner (team lead) | Create projects, invite people, control roles, see progress statistics   |
| Team member              | Create and move tasks, comment, see own tasks across projects            |
| Viewer (client, manager) | Follow progress without being able to change anything                    |
| Course instructor        | Architecture, code quality, security, tests, CI/CD, documentation        |
| Operator / DevOps        | One-command deployment, health checks, logs, configuration via env       |

## 3. Roles and permissions

Roles exist **per project**; there is no global administrator.

| Capability                                       | Viewer | Member | Owner |
| ------------------------------------------------ | :----: | :----: | :---: |
| See board, tasks, comments, history, statistics  |   ✅   |   ✅   |  ✅   |
| Create / edit / move / delete tasks              |   —    |   ✅   |  ✅   |
| Manage columns and labels                        |   —    |   ✅   |  ✅   |
| Comment; edit/delete **own** comments            |   —    |   ✅   |  ✅   |
| Rename, archive, delete project                  |   —    |   —    |  ✅   |
| Invite, revoke invitations, change roles, remove members | — |  —    |  ✅   |
| Leave project                                    |   ✅   |   ✅   | ✅ (not the last owner) |

## 4. User stories and acceptance criteria

### Accounts
- **US-1** As a visitor I want to register with name, email and password so that I can use the app.
  - AC: email is unique (case-insensitive) → otherwise 409; password ≥ 8 chars with letters and digits; I am signed in right after registration.
- **US-2** As a user I want to sign in and out.
  - AC: wrong credentials show one generic message; 10 failed attempts within 15 min are rate-limited (429); session survives page reloads and silently refreshes; logout invalidates the session.
- **US-3** As a user I want to change my name and password.
  - AC: password change requires the current password and signs out my other sessions.

### Projects and members
- **US-4** As a user I want to create a project and get a ready board.
  - AC: I become Owner; columns *To Do / In Progress / Done* and default labels are created.
- **US-5** As an Owner I want to rename, archive/restore and delete a project.
  - AC: archived projects are read-only and listed separately; deleting requires typing the project name.
- **US-6** As an Owner I want to invite a registered user by email with role Member or Viewer.
  - AC: unknown email → clear error; inviting an existing member or someone with a pending invitation → 409; the invitee is notified **in real time** (bell badge) and sees the invitation in *Invitations*.
- **US-7** As an invitee I want to accept or decline an invitation.
  - AC: accepting adds me with the invited role and opens the board; declined/revoked invitations cannot be accepted.
- **US-8** As an Owner I want to revoke invitations, change roles and remove members.
  - AC: the last Owner cannot be demoted/removed; a removed member immediately loses access, including live updates.

### Board and tasks
- **US-9** As a Member I want to add, rename, reorder and delete columns.
- **US-10** As a Member I want to create tasks with title, description, assignee, due date, priority and labels.
  - AC: assignee must be a project member; labels must belong to the project.
- **US-11** As a Member I want to drag tasks within and between columns.
  - AC: order is persisted; the change appears immediately (optimistic UI) and is rolled back with a message if the server rejects it.
- **US-12** As a Member I want to be protected from overwriting others' changes.
  - AC: saving a task that changed meanwhile returns 409; the UI offers *Load latest* or *Keep my changes*.
- **US-13** As a team member I want to comment on tasks and see the history of changes.
  - AC: only the author can edit/delete a comment; history shows who changed what and when.
- **US-14** As a user I want overdue tasks to stand out. — AC: open tasks past their due date are highlighted.

### Search and insights
- **US-15** As a user I want to filter the board by assignee, label, priority, overdue and search text.
- **US-16** As a user I want a *My tasks* page across all my projects with pagination.
- **US-17** As an Owner I want project statistics: tasks by status and assignee, overdue, closed in the last week.

### Real time
- **US-18** As a team member I want to see changes of others and who is on the board without reloading.
  - AC: tasks/columns/comments/invitations update live; presence avatars; offline indicator; after reconnection missed changes are loaded.

All stories are implemented; their automated coverage is listed in [`testing.md`](testing.md).

## 5. Non-functional requirements

| Category        | Requirement | How it is met |
| --------------- | ----------- | ------------- |
| Security        | Authorization on every endpoint and socket event; no IDOR | `requireProjectRole`, scoped queries, socket membership check — [security.md](security.md) |
| Security        | OWASP basics: hashing, CSRF, XSS, rate limits, secure headers | bcrypt, SameSite + Origin check, sanitisation + CSP, Helmet |
| Performance     | Board with 1 000+ tasks loads with p95 < 500 ms under 20 concurrent users | 81 ms p95 — [performance.md](performance.md) |
| Reliability     | No lost updates; consistent ordering under concurrency | optimistic locking, transactional moves with row locks |
| Availability    | Health checks; graceful shutdown | `/health` (DB check), Docker healthchecks |
| Usability / a11y | Responsive layout; keyboard and screen-reader support; WCAG AA contrast | semantic HTML, labels, focus trap, aria-live, keyboard alternative to DnD |
| Maintainability | Typed code, linting, ADRs, ≥ 40 automated tests, CI on every PR | TypeScript strict, ESLint/Prettier, 8 ADRs, 173 tests |
| Portability     | Start the whole system with one command | `docker compose up --build` |
| Observability   | Structured logs with request ids; audit trail | pino, `X-Request-Id`, activity log |
| API quality     | Uniform error format, validation, documentation | Zod, central error handler, OpenAPI at `/api/docs` |

## 6. Out of scope

E-mail delivery and verification, 2FA, file attachments, multiple boards per project, offline
editing.
