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

- Authentication (Phase 3/4, see docs/AUTHENTICATION.md): server-verified sessions; open-redirect
  sanitising (`safeNextPath`); e-mail links built from `SITE_URL`, never the Host header;
  enumeration-safe sign-up / sign-in / reset / resend; password reset only from a fresh e-mailed-link
  session (≤ 15 min) and it signs out other sessions; sign out everywhere revokes refresh tokens;
  protected routes redirect in `proxy.ts` and pages/actions re-verify; profile updates use the
  verified user id only.

## Planned (by phase)
- Rate limiting (per user + per IP) on AI, chart and auth endpoints; CAPTCHA (Turnstile) on
  sign-up/sign-in. Note: server-side auth calls reach Supabase from the server IP — verify Supabase's
  per-IP limits before launch.
- Optional TOTP MFA; data export and account deletion flows (promised in the landing FAQ).
- Webhook/return verification for Khalti (lookup API) and eSewa (HMAC + status API); idempotent
  transaction records.
- CSP, security headers, audit logs for admin actions, data export, account deletion.
- Legal: privacy policy, terms, AI disclaimer, refund policy drafts exist as pages — **must be
  reviewed by a qualified lawyer** (Nepal: Individual Privacy Act 2075 (2018); also GDPR/DPDP
  considerations for international users) before launch.
