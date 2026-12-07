# Astryva — permanent project instructions

Astryva is an AI-powered Vedic astrology SaaS. Calculations come from a deterministic engine;
the AI only explains calculated data. Read `PROJECT_STATUS.md` first in every session.

## Layout
- `apps/web` — Next.js 16 (App Router, React 19, TypeScript, Tailwind v4, Cache Components ON).
  **Next 16 differs from older versions**: read `apps/web/node_modules/next/dist/docs/` before
  using an API. Middleware is `proxy.ts`; `cookies()`/`headers()`/`params` are async.
- `services/astro` — Python FastAPI calculation service (Skyfield + JPL DE440s, MIT/public domain).
- `supabase/migrations` — SQL migrations (Phase 4+).
- `docs/` — architecture, decisions, roadmap. `docs/DECISION_LOG.md` records every major choice.

## Commands
- Engine tests: `cd services/astro && .venv/Scripts/python -m pytest -q`
- Engine dev server: `cd services/astro && .venv/Scripts/python -m uvicorn astro_engine.api:app --port 8765`
- Web: `cd apps/web && npm run typecheck && npm run lint && npm test && npm run build`

## Non-negotiable rules
1. Never fabricate astrological calculations, planetary positions, testimonials, user counts or prices.
   Every displayed chart value must come from `services/astro`.
2. The AI never computes charts; it receives engine output as structured facts.
3. Secrets only in server env vars. Modules that use secrets import `server-only`.
4. Every user-data table has Row Level Security; authorization is re-checked server-side.
5. Paid access is granted only after server-side payment verification, never on a redirect.
6. Astrology is presented as traditional interpretive guidance — no medical/legal/financial
   guarantees, no claim that it is established predictive science.
7. Do not use Swiss Ephemeris (AGPL / paid licence) unless the owner records a licence decision.
8. A feature is complete only when implemented, tested (tests actually run), typechecked,
   linted, verified in the running app, and documented in `PROJECT_STATUS.md`.
9. Ask before: purchases, paid API commitments, registering services, production deploys,
   destructive DB operations, committing secrets.
10. This folder is its own git repo. The parent home-directory repo must never be touched.

## Engine conventions (defaults)
Sidereal zodiac · Lahiri ayanamsa · whole-sign houses · mean node · geocentric apparent positions ·
Vimshottari with Julian year (365.25 d). Store `engine_version` + `settings_fingerprint` with every
saved chart. Supported dates: 1850–2149 (DE440s range).
