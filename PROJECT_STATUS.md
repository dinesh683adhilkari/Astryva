# Project status — Astryva

_Last updated: 2026-12-07_

> Phase numbering: the owner's brief "Phase 2 — Supabase database & backend foundation" is the
> data-layer half of roadmap **Phase 4** (auth UI pages are the other half).

## Current phase
Roadmap Phase 4 — **database & backend foundation: code complete and verified locally;
blocked on applying the migration to Supabase and running the live tests** (credentials not yet in
`apps/web/.env.local`). Auth UI pages (sign-up/login/reset) not started.

## Completed
- Phase 1: research, architecture, docs, `CLAUDE.md`.
- Phase 2: isolated git repo; Next.js 16.5 app with design system.
- Phase 3 (partial): landing page with live engine sky wheel; legal drafts.
- Phase 6 (core): calculation engine (see `docs/ASTROLOGY_ENGINE.md`).
- **Phase 4 data layer (this milestone):**
  - Migration `supabase/migrations/20261207120000_core_schema.sql`: 8 tables, constraints,
    indexes, triggers (sign-up bootstrap, e-mail mirror, updated_at, profile cap), functions
    (`increment_usage`, `set_default_birth_profile`), least-privilege grants, RLS on all tables.
    Rollback script (destructive, approval required) in `supabase/rollbacks/`.
  - Supabase SSR integration: browser/server/admin clients, `src/proxy.ts` session refresh with
    `getClaims()`, `requireUser()`; validated env with clear errors when variables are missing.
  - Services: user profile & preferences, birth profiles, chart persistence (engine → Supabase
    with cache key + reproducibility metadata), subscriptions (read side), usage (atomic limits),
    AI conversations/messages.
  - Database types (hand-written; compile-time probe confirmed they reject wrong columns/types).

## Test results (executed 2026-12-07)
| Suite | Result |
|---|---|
| Engine pytest | **47 passed** |
| Web unit tests (env, validation, error mapping, proxy paths, astro client, chart service) | **39 passed** |
| Local migration + RLS tests (PGlite Postgres, Supabase roles/auth emulated) | **28 passed** |
| **Live Supabase integration tests** | **11 skipped — NOT run** (no credentials; migration not applied) |
| Typecheck / lint / `next build` | clean / clean / succeeded |
| Manual: production server + engine | landing page renders live positions; legal pages 200; proxy active |
| Secret scan | no secret names or server-only modules in `.next/static`; no secrets in tracked files |

RLS has been verified **only against local Postgres**, not yet against the Supabase project.

## Bugs found and fixed this milestone
- Zod 4 `.partial()` kept `.default()` values: a birth-profile patch would have silently reset
  `relationship` to "self" (and a rename without title to "New conversation"). Fixed; regression test added.

## Pending (next tasks, in order)
1. **Owner:** add Supabase keys to `apps/web/.env.local`; apply the migration (`supabase/README.md`).
2. Run `RUN_SUPABASE_LIVE_TESTS=1 npm run test:live` (with the engine running) and record results here.
3. Auth UI: sign-up, e-mail verification callback route, login, logout, password reset, account
   settings; then landing-page CTAs.
4. Phase 5: onboarding + birthplace search (geocoder decision) + `timezonefinder` in the engine.

## Known issues / limitations
- `src/lib/db/types.ts` is hand-written; regenerate with the CLI once linked.
- Usage limits per plan are not configured (business decision; Phase 13). `consumeUsage` takes the limit as an argument.
- Account deletion = deleting the auth user (cascades); the user-facing flow is Phase 4/15.
- Existing tables in the Supabase project could not be inspected (no credentials); the migration
  stops with an error rather than altering any pre-existing table of the same name.
- When the engine is down at build/request time, `sky-now` logs an opaque error (the error loses its type crossing the `use cache` boundary); the page correctly shows the unavailable state. Improve logging later.
- No light theme; mobile nav hides section links below `md`.
- Landing FAQ mentions export/delete controls not yet shipped — verify before launch.

## Missing credentials
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (and `NEXT_PUBLIC_SUPABASE_URL`) in
`apps/web/.env.local` · Anthropic (or other) API key · Khalti/eSewa merchant credentials ·
geocoding provider (if commercial) · Sentry DSN.

## Decisions required from the owner
1. International payments route (D-005) and plan prices/allowances (also sets usage limits).
2. Confirm proceeding without Swiss Ephemeris (D-002).
3. Geocoding provider for birthplace search.
4. Legal review of privacy policy / terms before launch.
