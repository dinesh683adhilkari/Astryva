import "server-only";

import type { PlanId, Subscription } from "@/lib/db/types";
import { fromDbError } from "@/lib/errors";
import type { Db } from "@/lib/supabase/server";

/**
 * Read side of subscriptions. Users can only read their own rows (RLS) and cannot write any.
 * Creating/extending subscriptions happens only after server-side payment verification
 * (Phase 13) via the admin client; there is deliberately no write function here yet.
 */

export type EffectivePlan = { planId: PlanId; subscription: Subscription | null };

export function isSubscriptionActive(s: Pick<Subscription, "status" | "starts_at" | "expires_at">, now = new Date()): boolean {
  if (s.status !== "active") return false;
  if (new Date(s.starts_at) > now) return false;
  return s.expires_at === null || new Date(s.expires_at) > now;
}

/** The plan in force right now: the active paid subscription expiring last, else free. */
export async function getEffectivePlan(db: Db, now = new Date()): Promise<EffectivePlan> {
  const { data, error } = await db
    .from("subscriptions")
    .select("*")
    .eq("status", "active")
    .lte("starts_at", now.toISOString())
    .or(`expires_at.is.null,expires_at.gt.${now.toISOString()}`)
    .order("expires_at", { ascending: false, nullsFirst: true })
    .limit(1)
    .maybeSingle();
  if (error) throw fromDbError(error, "subscription");
  return data && isSubscriptionActive(data, now)
    ? { planId: data.plan_id, subscription: data }
    : { planId: "free", subscription: null };
}

export async function listMySubscriptions(db: Db): Promise<Subscription[]> {
  const { data, error } = await db.from("subscriptions").select("*").order("created_at", { ascending: false });
  if (error) throw fromDbError(error, "subscriptions");
  return data;
}
