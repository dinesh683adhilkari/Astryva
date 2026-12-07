import "server-only";

import { z } from "zod";

import { fromDbError, ServiceError } from "@/lib/errors";
import type { Db } from "@/lib/supabase/server";
import { Id, parse } from "@/lib/validation";

/**
 * Daily usage counters. Users can read their own counters (RLS) but never write them.
 * Consumption goes through public.increment_usage (service_role only), which checks the
 * limit and increments in one atomic statement — no read-then-write race.
 *
 * Per-plan limits are business configuration decided in Phase 13; callers pass the limit.
 */

const Feature = z.string().regex(/^[a-z][a-z0-9_]{1,49}$/, "invalid feature name");

/** Consume `amount` units of `feature` for today (UTC). Throws limit_reached if it would exceed `limit`. */
export async function consumeUsage(
  adminDb: Db,
  userId: string,
  feature: string,
  opts: { amount?: number; limit: number | null },
): Promise<number> {
  const uid = parse(Id, userId);
  const f = parse(Feature, feature);
  const amount = opts.amount ?? 1;
  if (!Number.isInteger(amount) || amount <= 0) throw new ServiceError("validation", "amount must be a positive integer");

  const { data, error } = await adminDb.rpc("increment_usage", {
    p_user_id: uid,
    p_feature: f,
    p_amount: amount,
    p_limit: opts.limit,
  });
  if (error) throw fromDbError(error, "usage");
  if (data === null) throw new ServiceError("limit_reached", `Daily limit reached for ${f}`, { limit: opts.limit });
  return data;
}

/** Today's (UTC) count for the signed-in user. */
export async function getTodayUsage(db: Db, feature: string, today = new Date()): Promise<number> {
  const f = parse(Feature, feature);
  const { data, error } = await db
    .from("user_usage")
    .select("usage_count")
    .eq("feature_name", f)
    .eq("usage_date", today.toISOString().slice(0, 10))
    .maybeSingle();
  if (error) throw fromDbError(error, "usage");
  return data?.usage_count ?? 0;
}
