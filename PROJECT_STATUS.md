# Project status — Astryva

_Last updated: 2026-12-11_

> Phase numbering: the owner's brief "Phase 2 — Supabase database & backend foundation" is the
> data-layer half of roadmap **Phase 4** (auth UI pages are the other half).

## Current phase
Roadmap Phase 4 — **database & backend foundation: live-verified against Supabase on 2026-12-11.**
One owner step remains: reconcile the CLI migration history (needs interactive login).
Auth UI pages (sign-up/login/reset) not started.

## Completed
- Phase 1: research, architecture, docs, `CLAUDE.md`.
- Phase 2: isolated git repo; Next.js 16.5 app with design system.
- Phase 3 (partial): landing page with live engine sky wheel; legal drafts.
- Phase 6 (core): calculation engine (see `docs/ASTROLOGY_ENGINE.md`).
- **Phase 4 data layer:**
  - Migration `20261207120000_core_schema.sql` — **applied by the owner via SQL Editor (2026-12-11)**.
  - Supabase SSR integration, services, validation, DB types (see `CLAUDE.md` → Backend structure).
  - `supabase/verify/…verify.sql`: read-only catalog check, itself tested (passes on a correct
    schema; flags disabled RLS, a dropped policy and widened grants).
  - `supabase/config.jsonc` created with `supabase init` (local stack config only, no secrets).

## Live verification against project `ymelrgpmeavgxahztjvf` (2026-12-11)
Checked over the Data API with the secret key (no direct DB/catalog access available):
- All 8 tables exist; columns match the migration exactly; only `increment_usage` and
  `set_default_birth_profile` are exposed as RPC; `private.*` functions are not reachable (404).
- Anonymous (publishable key, no session) → `42501 permission denied` on all 8 tables and on `increment_usage`.
- Pre-existing auth users: 0 (so no accounts are missing a profile row).
- After the test run: 0 auth users and 0 rows in every table (cleanup confirmed).
- **Not verified directly:** catalog details (policy names/roles, index list, `relrowsecurity` flags,
  trigger state). They are exercised behaviourally by the live tests; for a direct check run
  `supabase/verify/20261207120000_core_schema.verify.sql` in the SQL Editor (read-only).

## Test results (executed 2026-12-11)
| Suite | Passed | Failed | Skipped |
|---|---|---|---|
| Engine — pytest | 47 | 0 | 0 |
| Web — astro client (`src/lib/astro/client.test.ts`) | 5 | 0 | 0 |
| Web — env/validation/errors/proxy (`src/lib/foundation.test.ts`) | 26 | 0 | 0 |
| Web — chart service (`src/server/services/chart.test.ts`) | 8 | 0 | 0 |
| Local DB — migration + RLS on PGlite (`src/test/db/rls.test.ts`) | 28 | 0 | 0 |
| Local DB — verify script (`src/test/db/verify-script.test.ts`) | 2 | 0 | 0 |
| **Live Supabase** (`src/test/integration/supabase.live.test.ts`, engine running) | **12** | 0 | 0 |
| **Total** | **128** | **0** | **0** |

Also: typecheck clean · lint clean (0 problems) · `next build` succeeded.

Live tests cover: connection; anon denied on all tables; sign-up trigger creates profile +
preferences; profile isolation; multiple birth profiles + default; cross-user read/update/delete
blocked; forged `user_id` → 42501; Zod and DB CHECK constraints (23514); single-default index
(23505); `set_default_birth_profile` own vs. other user (P0002); conversation detaches on profile
delete; engine-calculated chart saved, re-used from cache, invisible to others; direct chart
insert → 42501; conversations/messages isolated, forged assistant turn → 42501, cross-user message
→ FK reject; self-granted subscription → 42501, plan = free; usage limit enforced atomically,
user reset/RPC → 42501.

Manual (production build, Supabase configured, engine running): landing page renders live
positions; legal pages 200; unknown route 404; anonymous `/dashboard` and `/account/settings`
→ 307 to `/login?next=…`; forged session cookie → also redirected. Secret scan: the secret key
and engine key values appear nowhere in `.next` (client or server output) or in tracked files.

## Fixed this session
- Live assertions tightened: denials must return the exact code (42501 / FK / P0002), not "any
  error", so a test can no longer pass for the wrong reason.
- `supabase/.temp/cli-latest` (CLI cache) had been committed; untracked and now ignored.
- `ASTRO_SERVICE_URL`/`ASTRO_SERVICE_KEY` were missing from `.env.local`; re-added (new dev key).

## Pending (next tasks, in order)
1. **Owner:** reconcile migration history — `supabase/README.md` → "Reconcile migration history"
   (`supabase login`, `link`, `migration repair --status applied 20261207120000`). Do not `db push` first.
2. **Owner (optional, recommended):** run the read-only verify SQL in the SQL Editor; all rows `ok = true`.
3. Auth UI: `/login` (proxy already redirects there), sign-up, e-mail verification callback,
   logout, password reset, account settings; then landing-page CTAs.
4. Phase 5: onboarding + birthplace search (geocoder decision) + `timezonefinder` in the engine.

## Known issues / limitations
- `/login` does not exist yet, so the proxy's redirect for protected paths lands on a 404 (no
  protected pages exist yet either). Resolved by item 3.
- `src/lib/db/types.ts` is hand-written; regenerate with the CLI after linking.
- Usage limits per plan not configured (Phase 13 business decision).
- Account deletion = deleting the auth user (cascades, verified); user-facing flow pending.
- `sky-now` logs an opaque error when the engine is down (error type lost across `use cache`);
  the page correctly shows the unavailable state.
- No light theme; mobile nav hides section links below `md`.
- Landing FAQ mentions export/delete controls not yet shipped — verify before launch.

## Missing credentials
Supabase CLI login + database password (owner, for migration repair/type generation) ·
Anthropic (or other) API key · Khalti/eSewa merchant credentials · geocoding provider (if
commercial) · Sentry DSN.

## Decisions required from the owner
1. International payments route (D-005) and plan prices/allowances (also sets usage limits).
2. Confirm proceeding without Swiss Ephemeris (D-002).
3. Geocoding provider for birthplace search.
4. Legal review of privacy policy / terms before launch.
