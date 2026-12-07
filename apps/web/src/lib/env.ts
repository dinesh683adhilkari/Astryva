import { z } from "zod";

/**
 * Centralised, validated environment access.
 *
 * NEXT_PUBLIC_* values must be read with literal `process.env.NEXT_PUBLIC_…` expressions so
 * Next.js can inline them into the browser bundle. Server-only secrets live in
 * `@/lib/supabase/admin` (which imports "server-only"), never here.
 */

export class ConfigError extends Error {
  constructor(public readonly missing: string[], detail?: string) {
    super(`Missing or invalid environment configuration: ${missing.join(", ")}${detail ? ` (${detail})` : ""}`);
    this.name = "ConfigError";
  }
}

const PublicSupabaseEnv = z.object({
  url: z.url({ protocol: /^https?$/ }),
  publishableKey: z
    .string()
    .min(20)
    .refine((k) => !k.startsWith("sb_secret_"), "a secret key was supplied where the publishable key belongs"),
});
export type PublicSupabaseEnv = z.infer<typeof PublicSupabaseEnv>;

export function getPublicSupabaseEnv(): PublicSupabaseEnv {
  const raw = {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
  const parsed = PublicSupabaseEnv.safeParse(raw);
  if (!parsed.success) {
    const names = { url: "NEXT_PUBLIC_SUPABASE_URL", publishableKey: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" } as const;
    const missing = [...new Set(parsed.error.issues.map((i) => names[i.path[0] as keyof typeof names]))];
    const secretMisuse = parsed.error.issues.some((i) => i.message.includes("secret key"));
    throw new ConfigError(missing, secretMisuse ? "secret key in a public variable" : undefined);
  }
  return parsed.data;
}

/** True when Supabase is configured; lets optional features (e.g. session refresh) degrade gracefully. */
export function isSupabaseConfigured(): boolean {
  try {
    getPublicSupabaseEnv();
    return true;
  } catch {
    return false;
  }
}
