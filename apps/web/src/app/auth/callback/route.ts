import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { safeNextPath } from "@/lib/auth/redirect";
import { getSiteUrl } from "@/lib/auth/site-url";
import { createClient } from "@/lib/supabase/server";

/**
 * Landing point for every e-mailed link and OAuth redirect.
 *
 *  - `?token_hash=…&type=…` — e-mail templates that link here directly (works on any device):
 *    verified with verifyOtp. Each token works once and expires (Supabase default: 1 hour).
 *  - `?code=…` — PKCE flow (default templates, and OAuth): exchanged for a session using the
 *    code verifier cookie, so it only works in the browser that started the flow.
 *  - `?error=…` — Supabase reports an expired / invalid link or a cancelled OAuth consent.
 *
 * The destination is always a same-origin path (safeNextPath), so the link cannot be used as
 * an open redirect. Recovery links always land on /reset-password.
 */

const EMAIL_TYPES = new Set<EmailOtpType>(["signup", "email", "recovery", "invite", "email_change", "magiclink"]);
const TOKEN_HASH = /^[A-Za-z0-9_-]{10,200}$/;
const CODE = /^[A-Za-z0-9_-]{10,200}$/;

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const site = await getSiteUrl();
  const to = (path: string) => {
    const res = NextResponse.redirect(new URL(path, site), { status: 303 });
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("Referrer-Policy", "no-referrer"); // keep tokens out of Referer headers
    return res;
  };

  const errorCode = params.get("error_code") ?? params.get("error");
  if (errorCode) {
    if (errorCode === "otp_expired") return to("/login?error=link_expired");
    if (errorCode === "access_denied" && !params.get("error_code")) return to("/login?error=oauth_failed");
    return to("/login?error=link_invalid");
  }

  const db = await createClient();
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;
  const code = params.get("code");

  if (tokenHash && type) {
    if (!EMAIL_TYPES.has(type) || !TOKEN_HASH.test(tokenHash)) return to("/login?error=link_invalid");
    const { error } = await db.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) return to(error.code === "otp_expired" ? "/login?error=link_expired" : "/login?error=link_invalid");
    if (type === "recovery") return to("/reset-password");
    return to(safeNextPath(params.get("next"), "/settings/profile?notice=email-verified"));
  }

  if (code) {
    if (!CODE.test(code)) return to("/login?error=link_invalid");
    const { error } = await db.auth.exchangeCodeForSession(code);
    if (error) return to("/login?error=link_other_browser");
    return to(safeNextPath(params.get("next")));
  }

  return to("/login?error=link_invalid");
}
