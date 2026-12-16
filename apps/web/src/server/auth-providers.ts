import "server-only";

import { cacheLife } from "next/cache";
import { z } from "zod";

import { getPublicSupabaseEnv } from "@/lib/env";

/** OAuth providers Astryva supports in the UI (only shown when enabled in Supabase). */
export const SUPPORTED_OAUTH = ["google"] as const;
export type OAuthProvider = (typeof SUPPORTED_OAUTH)[number];

const Settings = z.object({ external: z.record(z.string(), z.boolean()) });

/**
 * Which supported OAuth providers are enabled in the Supabase project, read from the public
 * GET /auth/v1/settings endpoint (publishable key). Cached for minutes; on any failure the
 * buttons are simply hidden rather than shown broken.
 */
export async function getEnabledOAuthProviders(): Promise<OAuthProvider[]> {
  "use cache";
  cacheLife("minutes");
  try {
    const { url, publishableKey } = getPublicSupabaseEnv();
    const res = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: publishableKey },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const parsed = Settings.safeParse(await res.json());
    if (!parsed.success) return [];
    return SUPPORTED_OAUTH.filter((p) => parsed.data.external[p] === true);
  } catch {
    return [];
  }
}
