"use client";

import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "@/lib/db/types";
import { getPublicSupabaseEnv } from "@/lib/env";

/**
 * Supabase client for Client Components. Uses only the publishable key; every query is
 * subject to Row Level Security. createBrowserClient is a singleton per page load.
 */
export function createClient() {
  const { url, publishableKey } = getPublicSupabaseEnv();
  return createBrowserClient<Database>(url, publishableKey);
}
