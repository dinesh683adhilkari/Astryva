# Decision log

Format: ID · date · decision · reason · status.

### D-001 · 2026-12-07 · Separate git repository
The folder sat inside a git repo rooted at the user's home directory (containing another project).
Astryva has its own repo (`git init` in the project folder). **Accepted.**

### D-002 · 2026-12-07 · Calculation engine: Skyfield + JPL DE440s, not Swiss Ephemeris
Swiss Ephemeris is dual-licensed: AGPL-3.0 (running it in a network service obliges publishing the
whole service's source) or the Swiss Ephemeris Professional Licence (a contract form dated
Sept 2026 lists CHF 700; confirm current price at astro.com). Skyfield is MIT-licensed; DE440 is
produced by NASA/JPL and is reported to be public domain (secondary source — confirm with JPL/NAIF
before launch). Accuracy of DE440 exceeds astrological needs. The engine sits behind
`EphemerisProvider`, so a licensed Swiss Ephemeris provider can be added later.
**Accepted (pending JPL licence confirmation — see PROJECT_STATUS).**

### D-003 · 2026-12-07 · Default Jyotish conventions
Lahiri ayanamsa (Indian Calendar Reform Committee constants, IAU-1976 precession), whole-sign houses,
mean node, Julian-year Vimshottari. All are configurable per chart and stored with results.
Only ayanamsas whose constants are verified are offered (Lahiri now). **Accepted.**

### D-004 · 2026-12-07 · Phase order adjustment
Phase 6 (calculation engine) was started together with Phase 2. It needs no credentials, is the
highest technical risk, and the marketing hero renders live engine output. Phases 3–5 continue
in order. **Accepted.**

### D-005 · 2026-12-07 · Payments: prepaid time-boxed passes, provider-agnostic
Khalti and eSewa offer one-time payments with server-side verification (Khalti lookup API; eSewa
HMAC-signed response + status check). No evidence of recurring billing support was found
(Khalti: third-party source states it is unsupported; eSewa: nothing found). Subscriptions are
therefore modelled as prepaid periods (e.g. 1 / 12 months) with renewal reminders. International
cards: Stripe does not onboard Nepal-registered businesses; options to evaluate are a Nepali bank
card gateway (e.g. NIC Asia/Cybersource), or a merchant-of-record (Paddle / Lemon Squeezy) —
eligibility must be confirmed with each. **Proposed — owner decision required.**

### D-006 · 2026-12-07 · Web stack
Next.js 16.5 (Cache Components on), React 19.3, Tailwind 4.3, Zod 4, Motion 15, Supabase
(Auth/Postgres/RLS/Storage). Fonts (all SIL OFL via next/font, self-hosted): Fraunces (display),
Instrument Sans (UI), JetBrains Mono (numeric data). **Accepted.**

### D-007 · 2026-12-07 · AI provider abstraction
Provider-neutral adapter interface; first adapter Anthropic Claude (structured output + tool use),
OpenAI/Gemini adapters behind the same interface. Model IDs are configuration, not code. **Proposed.**

### D-008 · 2026-12-07 · Integrity-critical tables are server-write-only
`saved_charts`, assistant/tool `ai_messages`, `subscriptions` and `user_usage` cannot be written
by users even for their own rows. Reason: charts must be engine output only (the AI treats them
as fact); users must not forge AI replies, grant plans or reset limits. Writes use the secret-key
admin client only after `requireUser()` and an RLS-scoped ownership check; composite FKs
`(parent_id, user_id)` stop cross-user links even in server code. Everything else (profiles,
preferences, birth profiles, conversations, user turns) goes through RLS with the user's session.
**Accepted.**

### D-009 · 2026-12-07 · Local SQL/RLS testing with PGlite
`@electric-sql/pglite` (Apache-2.0, dev-only) runs the real migration files
against embedded Postgres with Supabase's roles, `auth.users` and `auth.uid()` emulated, so RLS
and constraints are tested in CI without Docker or credentials. It does not replace the live
Supabase suite, which remains required before the milestone is considered verified. **Accepted.**

### D-010 · 2026-12-07 · Session verification with getClaims()
Per current Supabase guidance: `proxy.ts` refreshes sessions via `auth.getClaims()`; server code
re-verifies with `getClaims()` in `requireUser()`; `getSession()` is never trusted server-side.
Env names follow the new API keys: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`. **Accepted.**

### D-011 · 2026-12-16 · Authentication design
Server Actions + `@supabase/ssr` cookies; identity only from `getClaims()`. E-mail links land on
`/auth/callback`, which accepts both `token_hash` (cross-device) and PKCE `code`. `/reset-password`
requires a session created from an e-mailed link within 15 minutes (amr `otp`/`recovery`), so a
password-login or stolen session cannot change the password; signed-in users change it through an
e-mailed link too. Responses are enumeration-safe. `SITE_URL` is required in production for links.
Default post-login page is `/settings/profile` until a dashboard exists. **Accepted.**

