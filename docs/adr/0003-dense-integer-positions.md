# ADR 0003: Ordering of columns and tasks with dense integer positions

- Status: Accepted
- Date: 2026-12-13

## Context

Tasks are reordered by drag & drop inside a column and between columns; columns are reordered on
the board. The order must be persisted and concurrent moves must not corrupt it.

## Considered options

1. **Dense integers (0..n-1), renumbered in a transaction** — simple invariants, easy to test;
   a move updates the positions of the affected siblings (O(n) rows, n = tasks in a column).
2. **Fractional / gap positions (e.g. 1000, 1500, …) or LexoRank strings** — a move touches one
   row, but needs periodic rebalancing and the order representation is opaque.
3. **Linked list (`prevId`)** — single-row inserts, but reading the order needs recursive queries
   and concurrent moves easily break the chain.

## Decision

Option 1. Every move runs inside a single database transaction which locks the affected rows,
shifts siblings and sets the new position. Columns hold at most a few hundred tasks, so the O(n)
update is cheap (measured in `docs/performance.md`).

## Consequences

- ✅ Invariant "positions in a column are exactly 0..n-1" can be asserted in tests.
- ✅ The client can send a target index, which maps naturally onto vue-draggable-plus events.
- ⚠️ A move writes multiple rows; acceptable for board sizes in scope.
