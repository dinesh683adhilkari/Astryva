# Project status — Astryva

_Last updated: 2026-12-07_

## Current phase
Phase 3 (marketing site) in progress; Phase 6 engine core done early (see D-004).

## Completed
- Phase 1: research, architecture, all docs in `docs/`, `CLAUDE.md`.
- Phase 2: isolated git repo; Next.js 16.5 app (`apps/web`) with design tokens, OFL fonts,
  skip link, reduced-motion support.
- Phase 3 (partial): landing page (hero with **live sidereal sky wheel from the engine**, how it
  works, features, plans without prices, FAQ), legal pages (disclaimer, privacy draft, terms draft).
- Phase 6 (core): FastAPI service — historical tz resolution, Skyfield/DE440s positions,
  Lahiri ayanamsa, mean/true node, lagna/MC, whole-sign/equal houses, lordship, conjunctions,
  graha drishti, dignity, nakshatra/pada, D1/D2/D3/D7/D9/D10/D12, Vimshottari (3 levels),
  panchang, transits; service-key auth.

## Test results (executed 2026-12-07)
- `services/astro`: pytest — **47 passed**.
- `apps/web`: typecheck clean · lint clean · vitest **5 passed** · `next build` succeeded.
- Manual E2E: production build + live service → landing page rendered real positions
  (e.g. 7 Dec 2026 15:13 UTC: Sun 21°17′ Scorpio, Saturn ℞ Pisces); service key absent from
  HTML; unauthenticated service call → 401; legal pages 200; unknown route 404.

## Pending (next tasks, in order)
1. Phase 4: Supabase project → migrations (profiles, birth_profiles, chart_results) with RLS,
   `@supabase/ssr` auth (sign-up, verify, login, reset, logout), `proxy.ts`, account settings.
2. Add sign-up/login CTAs to the landing page once auth exists.
3. Phase 5: onboarding + birthplace search (geocoder choice) + `timezonefinder` in the service.
4. Engine: reference-chart cross-validation fixtures; tithi/nakshatra end times.

## Known issues / limitations
- No light theme yet. Mobile nav hides section links below `md` (header shows only "Explore").
- Landing FAQ describes privacy controls (export/delete) that ship in Phases 4/15 — verify all
  marketing claims against shipped features before launch.
- Engine: see "Known limitations" in `docs/ASTROLOGY_ENGINE.md`.

## Missing credentials
Supabase project (URL, publishable key, secret key) · Anthropic (or other) API key ·
Khalti/eSewa merchant credentials · geocoding provider (if commercial) · Sentry DSN.

## Decisions required from the owner
1. International payments route (D-005) and plan prices/allowances.
2. Confirm we proceed without Swiss Ephemeris (D-002), or purchase its professional licence.
3. Geocoding provider for birthplace search.
4. Legal review of privacy policy / terms before launch.
