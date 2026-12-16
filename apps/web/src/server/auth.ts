import "server-only";

import { io } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { safeNextPath } from "@/lib/auth/redirect";
import { ServiceError } from "@/lib/errors";
import { createClient, type Db } from "@/lib/supabase/server";

export type AuthUser = { id: string; email: string | null };

const AmrEntry = z.object({ method: z.string(), timestamp: z.number() });
const Claims = z.object({
  sub: z.uuid(),
  email: z.string().optional(),
  amr: z.array(AmrEntry).optional(),
});
type Claims = z.infer<typeof Claims>;

/**
 * Verified JWT claims for this request, or null.
 * getClaims() validates the signature (this project uses ES256 keys, verified locally against
 * the JWKS) and expiry. Never derive identity from getSession() or from client-supplied ids.
 */
export async function getVerifiedClaims(db: Db): Promise<Claims | null> {
  // getClaims() reads the clock (session expiry). With Cache Components, a clock read after
  // cookies() is still an error during runtime prerendering; io() excludes what follows from
  // every prerender and resolves immediately in real requests, actions and route handlers.
  await io();
  const { data, error } = await db.auth.getClaims();
  if (error || !data?.claims) return null;
  const parsed = Claims.safeParse(data.claims);
  return parsed.success ? parsed.data : null;
}

export async function getCurrentUser(db: Db): Promise<AuthUser | null> {
  const claims = await getVerifiedClaims(db);
  return claims ? { id: claims.sub, email: claims.email ?? null } : null;
}

export async function requireUser(db: Db): Promise<AuthUser> {
  const user = await getCurrentUser(db);
  if (!user) throw new ServiceError("unauthorized", "Sign-in required");
  return user;
}

/** For Server Components: the verified user, or a redirect to /login?next=<path>. */
export async function requirePageUser(currentPath: string): Promise<{ db: Db; user: AuthUser }> {
  const db = await createClient();
  const user = await getCurrentUser(db);
  if (!user) redirect(`/login?next=${encodeURIComponent(safeNextPath(currentPath))}`);
  return { db, user };
}

/** Methods recorded when a session is created from an e-mailed one-time link. */
const LINK_METHODS = new Set(["otp", "recovery", "magiclink", "email/signup", "invite"]);
export const RESET_WINDOW_SECONDS = 15 * 60;

/**
 * True if this session was created from an e-mailed link within the reset window.
 *
 * Password reset requires this: a session from a recovery link proves control of the mailbox
 * *now*. A password-login session (or a stolen long-lived one) cannot set a new password here
 * without the current one. Supabase records recovery-link sessions as amr method "otp", which is
 * the same proof of mailbox control as a verification link — both are accepted.
 */
export function isRecentLinkSession(claims: Pick<Claims, "amr"> | null, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  if (!claims?.amr) return false;
  return claims.amr.some(
    (a) => LINK_METHODS.has(a.method) && a.timestamp <= nowSeconds + 60 && nowSeconds - a.timestamp <= RESET_WINDOW_SECONDS,
  );
}
