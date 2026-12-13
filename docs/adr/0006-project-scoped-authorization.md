# ADR 0006: Project-scoped authorization (RBAC per project, 404 for non-members)

- Status: Accepted
- Date: 2026-12-13

## Context

There is no global admin role. Permissions depend only on the user's role **inside a project**
(Owner > Member > Viewer). Every endpoint and WebSocket event must check them to prevent IDOR.

## Considered options

1. Check permissions ad hoc inside each service function.
2. **Nested routes `/projects/:projectId/...` + one `requireProjectRole(minRole)` guard**, and
   services that always scope queries by `projectId` (`where: { id: taskId, projectId }`).
3. Policy engine (CASL, Casbin) — expressive but overkill for a 3-level hierarchy.

## Decision

Option 2.

- `requireProjectRole('VIEWER' | 'MEMBER' | 'OWNER')` loads the caller's membership once and
  attaches it to `req.membership`; roles are compared by rank.
- **Non-member or non-existent project → `404 Not Found`** (does not disclose that a foreign
  project id exists). **Member with insufficient role → `403 Forbidden`.**
- Write actions on archived projects → `403` (only unarchive/delete allowed).
- Nested resources (columns, tasks, comments, labels) are always looked up **together with
  `projectId`**, so a task id from another project yields 404 even for a valid member.
- Socket.IO `project:join` uses the same `findMembership` function.

| Action                                         | Viewer | Member | Owner |
| ---------------------------------------------- | :----: | :----: | :---: |
| Read board, tasks, comments, members, stats    |   ✅   |   ✅   |  ✅   |
| Create/edit/move/delete tasks, comment         |   ❌   |   ✅   |  ✅   |
| Manage columns and labels                      |   ❌   |   ✅   |  ✅   |
| Edit/delete own comments                       |   ❌   |   ✅   |  ✅   |
| Rename/archive/delete project                  |   ❌   |   ❌   |  ✅   |
| Invite, revoke invitations, change roles, kick |   ❌   |   ❌   |  ✅   |
| Leave project                                  |   ✅   |   ✅   | ✅ (not the last owner) |

## Consequences

- ✅ One place to audit authorization; covered by "no rights" / "foreign project" tests.
- ⚠️ Membership lookup on every request (indexed PK lookup, negligible).
