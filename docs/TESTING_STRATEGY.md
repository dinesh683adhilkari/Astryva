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
| Auth unit | Vitest: `src/lib/auth/auth-core.test.ts`, `src/server/actions/actions.test.ts` (Supabase mocked) | open-redirect cases, schemas, reset gate, every Server Action, `/auth/callback` |
| Auth live | Vitest: `src/test/integration/auth.live.test.ts` | registration + single-use verification, identical invalid-credential errors, recovery + old password rejected + other sessions ended, local/global sign-out, refresh, expired/tampered JWT, metadata privilege escalation, cross-user profiles |
| E2E | Playwright (`e2e/`, `npm run build && npm run test:e2e`) against the production build on :3123, desktop + mobile Chromium | auth flows end to end; later: chart → AI → report → payment |
| Security | Cross-user RLS tests against a Supabase test project; webhook signature tests; rate-limit tests | RLS + auth done; webhooks Phase 13 |

**Live/E2E notes.** E-mail links are minted with the admin `generateLink` API, so tests never send
e-mail (no bounces from `@example.com`). Every test user is deleted afterwards. Supabase limits
sign-ins to ~30 per 5 minutes per IP: run the live suite and the E2E suite at least 5 minutes apart
(or raise the limit on a dedicated test project).

## Engine reference policy
Every calculation has (a) a rule test from its traditional definition and (b) where possible an
independent external reference (published astronomical events, tzdb facts). Next: a reference
chart set cross-checked against an independent Jyotish program, stored as fixtures.

Never mark a test as passed unless it was executed; record results in `PROJECT_STATUS.md`.
