# ADR 0008: Modular monolith instead of microservices

- Status: Accepted
- Date: 2026-12-13

## Context

The backend covers authentication, projects & membership, invitations, the board (columns,
tasks, labels), comments, statistics and real-time delivery. The team is one or two developers,
the expected load is hundreds of concurrent users, and most operations touch several of these
areas at once inside one transaction (e.g. moving a task writes positions, the activity log and
publishes an event; accepting an invitation changes the invitation and creates a membership).

## Considered options

| Criterion                          | Modular monolith (one deployable)                 | Microservices (auth, boards, notifications, …)                   |
| ---------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------- |
| Cross-module consistency           | ✅ Single ACID transaction                         | ❌ Sagas / outbox, eventual consistency                           |
| Authorization (membership on every call) | ✅ In-process function call                  | ⚠️ Network call or replicated membership data in every service  |
| Development & debugging            | ✅ One repo, one process, one debugger             | ❌ Many processes, distributed tracing needed                     |
| Deployment / ops                   | ✅ 1 API container + DB + nginx                    | ❌ Service discovery, gateway, per-service DBs, more CI pipelines |
| Independent scaling                | ⚠️ Scale the whole API horizontally               | ✅ Per service                                                    |
| Team autonomy                      | ⚠️ Shared codebase                                | ✅ Independent teams and releases                                 |
| Fit for course scope and team size | ✅                                                 | ❌ Overhead dominates                                              |

## Decision

A **modular monolith**: one Express + Socket.IO process with feature modules
(`modules/auth`, `projects`, `invitations`, `board`, `comments`, `stats`, `my`, `realtime`).
Modules communicate through service functions and an in-process **domain event bus**
(`lib/events.ts`); the realtime layer only subscribes to events, so HTTP services do not depend
on Socket.IO. Shared concerns (auth, project access guard, validation, errors) live in
`middleware/` and `lib/`.

## Consequences

- ✅ Strong consistency and simple, fast tests (integration tests hit the real app + DB).
- ✅ Clear seams: the event bus and per-module routers would allow extracting e.g. notifications
  into a separate service later (replace the bus with Redis/NATS, add the Socket.IO Redis adapter).
- ⚠️ Horizontal scaling requires the Redis adapter for Socket.IO and a shared rate-limit store
  (documented in ADR 0007 and `docs/performance.md`).
