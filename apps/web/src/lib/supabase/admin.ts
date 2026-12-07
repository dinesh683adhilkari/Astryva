import "server-only";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/db/types";
import { ConfigError, getPublicSupabaseEnv } from "@/lib/env";
import type { Db } from "@/lib/supabase/server";

/**
 * Privileged Supabase client (secret key — bypasses Row Level Security).
 *
 * Use ONLY for writes users must not be able to make themselves, after the caller's identity
 * and ownership have been verified with the user-scoped client:
 *   - saving engine-calculated charts (integrity of calculated data)
 *   - assistant/tool messages produced by the AI pipeline
 *   - usage counters and subscription changes after payment verification
 *   - admin operations (Phase 14)
 * Never use it for ordinary reads/writes a user can make under RLS.
 */
export function createAdminClient(): Db {
  const { url } = getPublicSupabaseEnv();
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key || key.length < 20) throw new ConfigError(["SUPABASE_SECRET_KEY"]);
  if (key.startsWith("sb_publishable_")) {
    throw new ConfigError(["SUPABASE_SECRET_KEY"], "publishable key supplied where the secret key belongs");
  }
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
