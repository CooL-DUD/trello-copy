# ADR 0005: CSRF protection with SameSite cookies + Origin verification

- Status: Accepted
- Date: 2026-12-13

## Context

Authentication cookies are attached by the browser automatically (ADR 0004), so a malicious site
could try to trigger state-changing requests on behalf of a signed-in user.

## Considered options

1. **Synchronizer / double-submit CSRF token** — server issues a token, the SPA echoes it in a
   header (`X-CSRF-Token`). Robust, but requires an extra endpoint or a readable cookie, token
   refresh logic in the client and in the Socket.IO handshake.
2. **SameSite cookies + Origin/Referer check** — recommended by OWASP as a primary defence for
   APIs used by same-site SPAs. No client changes.
3. **SameSite only** — `Lax` still allows top-level GET navigations, and older browsers or
   same-site subdomains weaken it; not sufficient alone.

## Decision

Option 2 (defence in depth):

- `access_token` is `SameSite=Lax`, `refresh_token` is `SameSite=Strict` and path-scoped to
  `/api/auth`.
- `csrfProtection` middleware rejects every non-safe request (`POST`, `PUT`, `PATCH`,
  `DELETE`) whose `Origin` (or, if absent, `Referer`) is not in the `CORS_ORIGINS` allow-list
  with `403 CSRF_REJECTED`.
- GET endpoints are strictly read-only, so `Lax` navigations cannot change state.
- The API only accepts `application/json` bodies; a cross-site HTML form cannot send JSON, and a
  `fetch` with JSON from another origin triggers a CORS preflight, which is denied for unknown
  origins.
- Requests without both `Origin` and `Referer` are allowed: browsers always send `Origin` on
  cross-site non-GET requests, so such requests come from non-browser clients (curl, k6, tests)
  which cannot use the victim's cookies.
- Socket.IO checks the handshake `Origin` via its CORS configuration.

## Consequences

- ✅ No CSRF token plumbing in the SPA or the socket client.
- ✅ Covered by integration tests (`foreign Origin → 403`).
- ⚠️ `CORS_ORIGINS` must list every origin that serves the SPA (documented in `.env.example`).
- If the API ever needs to be called cross-site from browsers, switch to option 1.
