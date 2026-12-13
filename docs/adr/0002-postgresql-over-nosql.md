# ADR 0002: Relational database (PostgreSQL + Prisma) instead of NoSQL

- Status: Accepted
- Date: 2026-12-13

## Context

The domain is strongly relational: users ↔ projects (many-to-many with a role), projects → columns
→ tasks, tasks ↔ labels (many-to-many), comments and an activity log referencing tasks and users.
Key requirements:

- **Permission checks on every request** (join "membership of user X in project Y").
- **Transactional reordering** of tasks/columns and optimistic locking (`version` column).
- **Server-side aggregation** for statistics (tasks by status, by assignee, overdue, closed per week).
- Integrity rules: one pending invitation per user and project, cascading deletes.

## Considered options

| Criterion                         | PostgreSQL (SQL)                          | MongoDB (document)                                   | Redis / key-value         |
| --------------------------------- | ----------------------------------------- | ---------------------------------------------------- | ------------------------- |
| Many-to-many (members, labels)    | Native joins, FK constraints              | Manual references or duplication                     | Manual                    |
| Multi-row transactions (reorder)  | ACID, mature                              | Supported (replica set required), more ceremony      | MULTI, no rollback        |
| Integrity (FK, CHECK, partial UQ) | Declarative                               | Application-level only (partial unique index exists) | None                      |
| Aggregations for statistics       | `GROUP BY`, `FILTER`, window functions    | Aggregation pipeline                                 | Not suitable              |
| Schema evolution                  | Migrations (Prisma Migrate)               | Schemaless — flexible but drift-prone                | —                         |
| Flexible payloads                 | `jsonb` (used for activity log payloads)  | Native                                               | Native                    |

## Decision

Use **PostgreSQL 16** accessed through **Prisma ORM 7** (driver adapter `@prisma/adapter-pg`).

- Typed client generated from `schema.prisma`, versioned SQL migrations.
- Constraints Prisma cannot express (partial unique index for pending invitations, CHECK
  constraints) are written as raw SQL inside migrations.
- Semi-structured data (activity log details) uses `jsonb`, giving us document-style flexibility
  where it is actually needed.

## Consequences

- ✅ Integrity guaranteed by the database, not only by application code.
- ✅ Statistics and filters are single SQL queries with indexes.
- ⚠️ Horizontal write scaling is harder than with some NoSQL stores — irrelevant at the project's
  scale; read replicas are possible later.
