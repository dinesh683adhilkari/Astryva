# Testing strategy

| Layer | Tool | Current |
|---|---|---|
| Engine unit + reference | pytest (`services/astro/tests`) | 47 tests passing |
| Engine HTTP | FastAPI TestClient | included above (auth, 422s, shapes) |
| Web unit | Vitest (`apps/web/src/**/*.test.ts`) | 39 passing (env, validation, errors, proxy, astro client, chart service) |
| DB local | Vitest + PGlite (`npm run test:db`): real migrations, emulated Supabase roles/auth | 30 passing (28 constraints/RLS/cascade + 2 verify-script, incl. a negative test) |
| DB live | Vitest against Supabase (`RUN_SUPABASE_LIVE_TESTS=1 npm run test:live`) | **12 passing** (2026-12-11, engine running); denials asserted by exact error code |
| Typecheck / lint | `next typegen && tsc`, ESLint | clean |
| Build | `next build` | passes |
| E2E | Playwright | from Phase 4 (registration → chart → AI → report → payment) |
| Security | Cross-user RLS tests against a Supabase test project; webhook signature tests; rate-limit tests | from Phase 4/13 |

## Engine reference policy
Every calculation has (a) a rule test from its traditional definition and (b) where possible an
independent external reference (published astronomical events, tzdb facts). Next: a reference
chart set cross-checked against an independent Jyotish program, stored as fixtures.

Never mark a test as passed unless it was executed; record results in `PROJECT_STATUS.md`.
