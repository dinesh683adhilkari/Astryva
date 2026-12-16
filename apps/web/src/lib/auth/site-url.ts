import "server-only";

import { headers } from "next/headers";

import { ConfigError } from "@/lib/env";

/**
 * The absolute origin used in links that Supabase e-mails (verification, password reset) and in
 * OAuth redirects.
 *
 * Production: `SITE_URL` is required. Request headers are never trusted there, because a forged
 * Host header could otherwise put an attacker's domain into a password-reset link.
 * Development: falls back to the request origin for convenience.
 *
 * Supabase additionally only redirects to URLs on the project's Redirect URL allow-list.
 */
export async function getSiteUrl(): Promise<string> {
  const configured = process.env.SITE_URL;
  if (configured) {
    let url: URL;
    try {
      url = new URL(configured);
    } catch {
      throw new ConfigError(["SITE_URL"], "not a valid URL");
    }
    if (process.env.NODE_ENV === "production" && url.protocol !== "https:" && !isLoopback(url.hostname)) {
      throw new ConfigError(["SITE_URL"], "must use https in production");
    }
    return url.origin;
  }
  if (process.env.NODE_ENV === "production") throw new ConfigError(["SITE_URL"]);

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (isLoopback(host.split(":")[0]) ? "http" : "https");
  return `${proto}://${host}`;
}

function isLoopback(hostname: string) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}
