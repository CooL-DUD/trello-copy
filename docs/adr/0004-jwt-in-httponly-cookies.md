# ADR 0004: JWT access/refresh tokens in httpOnly cookies (not localStorage)

- Status: Accepted
- Date: 2026-12-13

## Context

The SPA and the API are served from the same site (Vite proxy in development, nginx reverse proxy
in Docker). We need stateless authentication for REST and the Socket.IO handshake, silent
session renewal and the ability to revoke sessions (logout, password change).

## Considered options

| Criterion                        | JWT in `localStorage` + `Authorization` header | JWT in httpOnly cookies              | Server-side session (cookie + DB/Redis) |
| -------------------------------- | ---------------------------------------------- | ------------------------------------ | --------------------------------------- |
| Token theft via XSS              | ❌ Any injected script can read and exfiltrate | ✅ Not readable from JavaScript       | ✅ Not readable from JavaScript          |
| CSRF exposure                    | ✅ None (header not sent automatically)        | ⚠️ Needs SameSite + Origin check     | ⚠️ Needs SameSite + Origin check        |
| Socket.IO handshake              | Token must be passed manually                  | ✅ Cookie sent automatically          | ✅ Cookie sent automatically             |
| Revocation                       | Hard (stateless)                               | Short access TTL + stored refresh    | ✅ Immediate                             |
| Per-request DB lookup            | No                                             | No (only on refresh)                 | Yes                                     |

## Decision

- **Access token**: JWT (HS256, 15 min), cookie `access_token`, `HttpOnly`, `SameSite=Lax`, `Path=/`.
- **Refresh token**: JWT (7 days) with `jti` and `fam` (family id), cookie `refresh_token`,
  `HttpOnly`, `SameSite=Strict`, `Path=/api/auth` — it never reaches other endpoints.
- `Secure` flag is enabled in production (`COOKIE_SECURE=true`).
- Refresh tokens are stored **hashed (SHA-256)** in `refresh_tokens`. Each refresh **rotates** the
  token; presenting an already-used token is treated as theft and revokes the whole family.
- Logout revokes the current refresh token; password change revokes all of the user's tokens.
- The SPA retries a request once after `POST /api/auth/refresh` when it receives 401.

## Consequences

- ✅ XSS cannot steal long-lived credentials; at worst it acts within the open tab.
- ✅ Revocation granularity: ≤ 15 minutes for access tokens, immediate for refresh tokens.
- ⚠️ Cookies are sent automatically, so CSRF protection is mandatory — see ADR 0005.
