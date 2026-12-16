import "server-only";

import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { io } from "next/cache";
import { cookies } from "next/headers";

import type { Database } from "@/lib/db/types";
import { getPublicSupabaseEnv } from "@/lib/env";

export type Db = SupabaseClient<Database>;

/**
 * Per-request Supabase client for Server Components, Server Actions and Route Handlers.
 * Acts as the signed-in user (publishable key + session cookie), so Row Level Security applies.
 * Create a new one per request; never share across requests.
 */
export async function createClient(): Promise<Db> {
  const { url, publishableKey } = getPublicSupabaseEnv();
  const cookieStore = await cookies();
  // The client starts reading its session (and the clock, for expiry) as soon as it is built.
  // With Cache Components that read is an error during runtime prerendering even after
  // cookies(); io() keeps it out of every prerender and resolves immediately in real requests,
  // Server Actions and Route Handlers.
  await io();

  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component, where cookies are read-only. The proxy
          // (src/proxy.ts) refreshes the session and writes cookies on every request.
        }
      },
    },
  });
}
