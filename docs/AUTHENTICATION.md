# Authentication & account management

Supabase Auth (email + password; Google OAuth when enabled in Supabase) with `@supabase/ssr`
cookie sessions. Everything below lives in `apps/web`.

## Pages and routes
| Path | Purpose | Access |
|---|---|---|
| `/signup` | Create account (name optional, email, password ×2) | guests (signed-in → `/settings/profile`) |
| `/login` | Sign in; shows `?error=` / `?signed_out=` notices | guests |
| `/forgot-password` | Request a reset link | guests |
| `/verify-email` | "Check your inbox" + resend form (email never in the URL) | anyone |
| `/reset-password` | Choose a new password | only a session created from an e-mailed link ≤ 15 min ago |
| `/auth/callback` | Route Handler for every e-mailed link and OAuth redirect | anyone |
| `/settings/profile` | Edit profile, request password change, sign out / sign out everywhere | signed in |

Code map: `src/server/actions/{auth,profile}.ts` (Server Actions) · `src/app/auth/callback/route.ts` ·
`src/server/auth.ts` (`getVerifiedClaims`, `requireUser`, `requirePageUser`, `isRecentLinkSession`) ·
`src/lib/auth/redirect.ts` (`safeNextPath`) · `src/lib/auth/site-url.ts` · `src/lib/validation/auth.ts` ·
`src/lib/supabase/proxy.ts` (protected + guest-only routing) · `src/components/auth/*`.

## Flows
- **Sign-up** → `signUp` with `emailRedirectTo = SITE_URL/auth/callback?next=…` → always redirects to
  `/verify-email` (same response for new, existing and unconfirmed addresses).
- **Verification** → link opens `/auth/callback?token_hash=…&type=signup` (`verifyOtp`; works on any
  device) or `?code=…` (PKCE; same browser only) → session cookie → `next` or `/settings/profile`.
  Tokens are single-use; reuse → `/login?error=link_expired`.
- **Sign-in** → `signInWithPassword`; wrong password and unknown e-mail give one identical message;
  unconfirmed accounts (only reachable with the right password) get a resend link.
- **Forgot / reset** → `resetPasswordForEmail` (always the same "if an account exists…" reply) →
  callback with `type=recovery` → `/reset-password` → `updateUser({password})` → `signOut({scope:'others'})`.
  Signed-in users change their password the same way (button on the profile page), so a stolen
  session alone cannot change the password.
- **Sign-out** → `scope:'local'` (this device) or `scope:'global'` (revokes every refresh token).
- **Session persistence** → `proxy.ts` calls `getClaims()` on every request, refreshing expired access
  tokens with the refresh token; a revoked refresh token ends the session.

## Security properties (each covered by tests — see TESTING_STRATEGY.md)
- Identity only from `getClaims()` (JWT signature verified against the project's ES256 JWKS); never
  from `getSession()`, form fields or `user_metadata`. Profile updates use the verified `sub` and RLS.
- No privilege fields are user-writable: roles/plans are not in `user_metadata` checks or in any
  user-updatable column; `updateUser({data:{role:'admin'}})` changes nothing that is trusted.
- Open redirects: every `next` passes `safeNextPath` (same-origin path only; rejects `//`, `\`,
  schemes, control chars, multiply-encoded variants, `/auth/`, `/api/`, `/_next/`).
- Links in e-mails use `SITE_URL` (required in production) — never the request Host header.
- Callback responses: `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, 303.
- Enumeration: sign-up, forgot-password, resend give identical responses; sign-in errors identical.
- Passwords: 8–72 chars, Supabase's leaked-password/weak checks surfaced as field errors; values
  never echoed back to the form or logged. Auth failures are logged with error code only.

## Manual Supabase configuration (owner, dashboard)
1. **Authentication → URL Configuration**: Site URL = production origin; Redirect URLs include
   `https://<domain>/auth/callback` and `http://localhost:3000/auth/callback`.
2. **Email templates** (recommended, enables cross-device links): point links at the app, e.g.
   Confirm signup: `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email`;
   Reset password: `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery`.
   (Default templates also work, via the PKCE `?code=` path, but only in the same browser.)
3. **Password policy**: minimum length 8 (matches the app); enable leaked-password protection (Pro plan).
4. **Custom SMTP** before launch — the built-in sender is heavily rate-limited and not for production.
5. **Google** (optional): enable the provider with a Google Cloud OAuth client; the button appears
   automatically (read from `/auth/v1/settings`, cached for minutes).
6. **Rate limits**: Supabase limits auth requests per IP. Because sign-in runs in Server Actions,
   all users reach Supabase from the server's IP — **verify how the hosted project attributes client
   IPs before launch**, and add app-level rate limiting + CAPTCHA (Turnstile) on sign-up/sign-in.
7. Set `SITE_URL` in the production environment.
