# ADR 0007: Real-time updates with WebSocket (Socket.IO) instead of SSE or polling

- Status: Accepted
- Date: 2026-12-13

## Context

Several people work on one board simultaneously. They must see task/column changes, comments,
invitations and who is online within ~1 second, and the client must recover after network loss.

## Considered options

| Criterion                         | Short/long polling             | Server-Sent Events (SSE)                  | WebSocket via Socket.IO                         |
| --------------------------------- | ------------------------------ | ----------------------------------------- | ----------------------------------------------- |
| Latency                           | Poll interval (1–10 s)         | Real time                                 | Real time                                       |
| Direction                         | Client → server only           | Server → client only                      | Bidirectional (join/leave, presence, acks)      |
| Server load with N idle clients   | N requests per interval        | N open HTTP streams                       | N open sockets, no traffic when idle            |
| Rooms / per-project fan-out       | Manual                         | Manual                                    | Built in (`socket.join(room)`)                  |
| Reconnection & heartbeats         | n/a                            | Built-in auto-reconnect                   | Built in (exponential back-off, ping/pong)      |
| Auth with httpOnly cookie         | ✅                             | ✅                                        | ✅ (handshake carries the cookie)               |
| Horizontal scaling                | Trivial                        | Needs pub/sub                             | Needs adapter (Redis) — documented upgrade path |
| Proxy/firewall friendliness       | ✅                             | ✅                                        | ✅ (falls back to HTTP long-polling)            |

## Decision

Socket.IO 4 on the same HTTP server as the REST API.

- Handshake authenticated with the `access_token` httpOnly cookie; unauthenticated → `connect_error`.
- Rooms: `user:<id>` (private notifications such as invitations) and `project:<id>`.
- `project:join` checks membership with the same function as REST (`findMembership`), so a
  client cannot subscribe to a foreign project. Removing a member evicts their sockets.
- HTTP services publish domain events to an in-process bus; the realtime layer forwards them.
  REST stays the only write path — sockets are used for notifications, presence and acks.
- Presence is tracked per board with a socket counter per user (multiple tabs).
- Recovery: client shows an offline indicator, Socket.IO reconnects with back-off, then the
  client re-joins with `since` (last event time) and re-fetches the board snapshot; the ack
  reports how many changes were missed.

## Consequences

- ✅ Sub-second updates, presence and invitation notifications with one connection per tab.
- ✅ Single write path (REST) keeps validation, authorization and optimistic locking in one place.
- ⚠️ Single-instance in-memory presence. For multiple API instances add
  `@socket.io/redis-adapter` and move the event bus to Redis pub/sub (no API changes).
