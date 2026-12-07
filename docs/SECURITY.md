# Security & privacy

## In place
- Astro service: shared-secret header compared with `hmac.compare_digest`; startup refuses
  `ASTRO_ENV=production` without a ≥32-char key; OpenAPI/docs disabled in production; strict
  input validation (ranges, IANA tz, supported dates); typed 422 errors.
- Web: service key only in server env; the client module imports `server-only`; engine responses
  validated with Zod before display (malformed data is rejected, not shown). Verified: the key
  does not appear in rendered HTML.
- `.env*` files git-ignored; `.env.example` holds names only.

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
