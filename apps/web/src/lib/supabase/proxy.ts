import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { DEFAULT_AFTER_LOGIN, safeNextPath } from "@/lib/auth/redirect";
import type { Database } from "@/lib/db/types";
import { getPublicSupabaseEnv, isSupabaseConfigured } from "@/lib/env";

/** Route prefixes that require a signed-in user (optimistic check; pages re-verify). */
export const PROTECTED_PREFIXES = ["/dashboard", "/account", "/charts", "/chat", "/settings"] as const;

/** Pages only for signed-out visitors. /reset-password and /verify-email are deliberately absent. */
export const GUEST_ONLY_PATHS = ["/login", "/signup", "/forgot-password"] as const;

const matches = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((p) => matches(pathname, p));
}

export function isGuestOnlyPath(pathname: string): boolean {
  return GUEST_ONLY_PATHS.some((p) => matches(pathname, p));
}

function redirectWithCookies(target: URL, response: NextResponse): NextResponse {
  const redirect = NextResponse.redirect(target);
  // Carry over any refreshed/cleared auth cookies and cache headers.
  response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
  response.headers.forEach((value, key) => {
    if (/^(cache-control|expires|pragma)$/i.test(key)) redirect.headers.set(key, value);
  });
  return redirect;
}

/**
 * Refreshes the Supabase session cookie on each request and redirects anonymous users away
 * from protected routes. Authorization is NOT decided here: every Server Component, Server
 * Action and Route Handler re-verifies the user (see src/server/auth.ts).
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  if (!isSupabaseConfigured()) return NextResponse.next({ request });

  const { url, publishableKey } = getPublicSupabaseEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // Do not run code between client creation and getClaims(): it verifies the JWT and
  // triggers the refresh that keeps users signed in. Never trust getSession() here.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  const { pathname, search } = request.nextUrl;

  if (!signedIn && isProtectedPath(pathname)) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = `?next=${encodeURIComponent(`${pathname}${search}`)}`;
    return redirectWithCookies(login, response);
  }

  if (signedIn && isGuestOnlyPath(pathname)) {
    const dest = new URL(safeNextPath(request.nextUrl.searchParams.get("next"), DEFAULT_AFTER_LOGIN), request.url);
    return redirectWithCookies(dest, response);
  }

  return response;
}
