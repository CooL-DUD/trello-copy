# Performance

## Goal and metric

The most frequent and heaviest request is **loading a board** (`GET /api/projects/:id/board`):
every user opens it, and it is re-fetched after reconnects. Target: **p95 < 500 ms** for a board
with **1 500 tasks** under 20 concurrent users. Secondary: board search (`?q=`) and "My tasks"
(paginated, `GET /api/me/tasks`).

## Methodology

| Item          | Value                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------- |
| Tool          | [k6](https://k6.io) — script `perf/k6/board-load.js`                                         |
| Data          | `npm run db:seed:perf -w @trello/api` → project *Perf Board*: 6 users, 6 columns, 8 labels, **1 500 tasks**, 500 comments, 1 500 activity entries |
| Load          | 20 virtual users, 30 s, each iteration = board + board search (`q=payment`) + My tasks page 2 |
| Server        | API production build (`node dist/index.js`, `NODE_ENV=production`, `LOG_LEVEL=warn`), single Node 22 process |
| Database      | PostgreSQL 16 in Docker (same machine)                                                        |
| Machine       | Apple Silicon laptop (M-series), macOS; k6, API and DB on the same host                      |
| Client        | sends `Accept-Encoding: gzip` like a browser                                                  |
| Raw results   | `perf/results/before.json`, `perf/results/after.json`, `perf/results/after-full-board.json`  |

Reproduce:

```bash
npm run db:up && npm run db:deploy -w @trello/api
npm run db:seed:perf -w @trello/api
npm run build -w @trello/api && (cd apps/api && NODE_ENV=production LOG_LEVEL=warn node dist/index.js) &
k6 run perf/k6/board-load.js                       # default: first 100 tasks per column
k6 run -e BOARD_LIMIT=500 perf/k6/board-load.js    # whole board in one response
```

## Before

Single requests were fast (≈ 25–35 ms for the board), but under load the latency grew ×8:
the Node process was CPU-bound. The board was built with a Prisma `include`
(columns → tasks → assignee, labels, comment counts): several queries, hydration of ~1 500
ORM objects with relations, mapping to DTOs and `JSON.stringify` of a **708 KB** response
— all on the single event loop.

## Optimisations

1. **Board assembled by PostgreSQL** (`apps/api/src/modules/board/board.query.ts`): one SQL
   statement with `json_build_object` / `json_agg` returns the finished JSON document as text;
   Express sends it as is (no ORM hydration, no parse/stringify round-trip). Response shape is
   unchanged — all 135 API integration tests pass without modification.
2. **Pagination per column**: the board returns the first `limit` (default 100) tasks of each
   column plus `taskCount`; the UI shows "Show N more" which calls
   `GET /columns/:columnId/tasks?offset=…` with the same filters. Uses the existing
   `(column_id, position)` index and `row_number() OVER (PARTITION BY column_id)`.
3. **gzip compression** (`compression` middleware, threshold 1 KB): default board 311 KB → 22 KB on
   the wire.
4. **Trigram GIN indexes** (`pg_trgm`) on `tasks.title` and `tasks.description` for
   `ILIKE '%q%'` search (migration `search_trgm_indexes`; declared in `schema.prisma`, so there
   is no schema drift). B-tree indexes cannot serve infix search; with trigrams the planner
   switches to a bitmap index scan once the table is large.
5. Existing indexes used by these queries (from the initial migration): `tasks(column_id, position)`,
   `tasks(project_id)`, `tasks(assignee_id, due_date)` for My tasks, `task_labels(label_id)`,
   `comments(task_id, created_at)`, `project_members(user_id)`.

## Results (20 VUs, 30 s)

| Metric (ms)                    | Before (p95) | After, full board `limit=500` (p95) | After, default `limit=100` (p95) |
| ------------------------------ | -----------: | ----------------------------------: | -------------------------------: |
| **Board load**                 |    **279.5** |                           **152.5** |                         **80.6** |
| Board load — median            |        194.1 |                               106.5 |                             56.7 |
| Board search `q=payment`       |        255.0 |                               101.0 |                             68.5 |
| My tasks (page 2)              |        172.8 |                                70.0 |                             49.8 |
| Throughput, requests/s         |          117 |                                 272 |                              417 |
| Board response size            | 708 KB (raw) |                 778 KB raw / 51 KB gzip |       311 KB raw / **22 KB gzip** |
| Failed requests                |           0% |                                  0% |                               0% |

**Interpretation.** Moving JSON assembly into PostgreSQL and compressing the response cut board
p95 by **45 %** for the same amount of data and more than doubled throughput (less CPU per request
also speeds up the other endpoints sharing the event loop). Column pagination removes a further
**47 %**; overall board p95 went from **279 ms to 81 ms (−71 %)**, comfortably below the 500 ms
target, and throughput grew **×3.6**.

## Further steps (not needed at current scale)

- Run several API instances behind nginx (Socket.IO Redis adapter, see ADR 0007).
- Cache the board JSON per project in Redis, invalidated by the domain event bus.
- Virtualised rendering of very long columns in the SPA.
