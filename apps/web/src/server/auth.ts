import "server-only";

import { z } from "zod";

import { ServiceError } from "@/lib/errors";
import type { Db } from "@/lib/supabase/server";

export type AuthUser = { id: string; email: string | null };

const Claims = z.object({ sub: z.uuid(), email: z.string().optional() });

/**
 * The verified user for this request, or null.
 * getClaims() validates the JWT signature (locally with asymmetric keys, otherwise via the
 * Auth server). Never derive identity from getSession() or from client-supplied ids.
 */
export async function getCurrentUser(db: Db): Promise<AuthUser | null> {
  const { data, error } = await db.auth.getClaims();
  if (error || !data?.claims) return null;
  const parsed = Claims.safeParse(data.claims);
  if (!parsed.success) return null;
  return { id: parsed.data.sub, email: parsed.data.email ?? null };
}

export async function requireUser(db: Db): Promise<AuthUser> {
  const user = await getCurrentUser(db);
  if (!user) throw new ServiceError("unauthorized", "Sign-in required");
  return user;
}
