# Security & privacy

## In place
- Astro service: shared-secret header compared with `hmac.compare_digest`; startup refuses
  `ASTRO_ENV=production` without a ≥32-char key; OpenAPI/docs disabled in production; strict
  input validation (ranges, IANA tz, supported dates); typed 422 errors.
- Web: service key only in server env; the client module imports `server-only`; engine responses
  validated with Zod before display (malformed data is rejected, not shown). Verified: the key
  does not appear in rendered HTML.
- `.env*` files git-ignored; `.env.example` holds names only.

- Database (see docs/DATABASE_DESIGN.md): RLS on all 8 tables with `(select auth.uid())`;
  default Supabase grants revoked and narrowed per verb/column; `anon` has no table access;
  composite owner FKs; server-only writes for charts, assistant messages, subscriptions, usage;
  SECURITY DEFINER functions only in the unexposed `private` schema with `search_path = ''`.
  Verified locally (PGlite) and live against Supabase (2026-12-11: 12 tests, exact denial codes;
  anon gets 42501 on every table). Read-only catalog check: `supabase/verify/`.
- Sessions: `@supabase/ssr` cookies refreshed in `proxy.ts` via `getClaims()`; `requireUser()`
  re-verifies on the server. Secret key read only in `src/lib/supabase/admin.ts` (server-only);
  config validation refuses a secret key in a public variable and vice versa.

## Planned (by phase)
- Supabase Auth with SSR cookies (httpOnly, Secure, SameSite=Lax); `proxy.ts` for optimistic
  redirects only — authorization re-checked in every Server Action / Route Handler.
- RLS on every user table + automated cross-user access tests.
- Rate limiting (per user + per IP) on AI, chart and auth endpoints.
- Webhook/return verification for Khalti (lookup API) and eSewa (HMAC + status API); idempotent
  transaction records.
- CSP, security headers, audit logs for admin actions, data export, account deletion.
- Legal: privacy policy, terms, AI disclaimer, refund policy drafts exist as pages — **must be
  reviewed by a qualified lawyer** (Nepal: Individual Privacy Act 2075 (2018); also GDPR/DPDP
  considerations for international users) before launch.
