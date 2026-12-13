# ADR 0001: Monorepo with npm workspaces

- Status: Accepted
- Date: 2026-12-13

## Context

The project consists of a backend API (`apps/api`) and a SPA (`apps/web`). They are developed by
the same team, released together, and share tooling (ESLint, Prettier, TypeScript base config, CI).

## Considered options

1. **Two separate repositories** — independent versioning, but duplicated tooling and
   cross-repo PRs for every feature that touches both API and UI.
2. **Monorepo with npm workspaces** — one lockfile, one CI pipeline, shared configs, zero extra
   tooling (npm is already required).
3. **Monorepo with Nx / Turborepo / pnpm** — task caching and graph-aware builds, but extra
   tooling and learning curve that does not pay off for two packages.

## Decision

Option 2: a single repository with npm workspaces (`apps/api`, `apps/web`). Root holds shared
ESLint (flat config), Prettier and `tsconfig.base.json`; each workspace exposes the same script
names (`build`, `typecheck`, `test`) so the root can run them with `--workspaces`.

## Consequences

- ✅ One `npm ci` in CI, atomic PRs spanning API and UI.
- ✅ Consistent code style enforced from the root.
- ⚠️ No build caching; acceptable for the project size. Can migrate to Turborepo later without
  changing the layout.
