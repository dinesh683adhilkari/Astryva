import "server-only";

import type { BirthProfile, InsertRow, UpdateRow } from "@/lib/db/types";
import { fromDbError, ServiceError } from "@/lib/errors";
import type { Db } from "@/lib/supabase/server";
import { BirthProfileInput, BirthProfilePatch, Id, parse } from "@/lib/validation";

/**
 * Birth profiles (self, family, partner…). Uses the user-scoped client only: RLS guarantees a
 * user sees and changes nothing but their own rows. user_id is never taken from input — the
 * database fills it from the verified JWT (default auth.uid()) and RLS re-checks it.
 */

export async function listBirthProfiles(db: Db): Promise<BirthProfile[]> {
  const { data, error } = await db
    .from("birth_profiles")
    .select("*")
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true });
  if (error) throw fromDbError(error, "birth profiles");
  return data;
}

export async function getBirthProfile(db: Db, id: string): Promise<BirthProfile> {
  const profileId = parse(Id, id);
  const { data, error } = await db.from("birth_profiles").select("*").eq("id", profileId).maybeSingle();
  if (error) throw fromDbError(error, "birth profile");
  // Another user's profile is indistinguishable from a missing one (no existence leak).
  if (!data) throw new ServiceError("not_found", "birth profile not found");
  return data;
}

export async function createBirthProfile(db: Db, input: unknown): Promise<BirthProfile> {
  const p = parse(BirthProfileInput, input);
  const { count, error: countError } = await db.from("birth_profiles").select("id", { count: "exact", head: true });
  if (countError) throw fromDbError(countError, "birth profiles");

  const row: InsertRow<"birth_profiles"> = {
    profile_name: p.profileName,
    full_name: p.fullName ?? null,
    relationship: p.relationship,
    birth_date: p.birthDate,
    birth_time: p.birthTime,
    birth_time_accuracy: p.birthTimeAccuracy,
    birth_time_fold: p.birthTimeFold ?? null,
    birth_timezone: p.birthTimezone,
    birth_place: p.birthPlace,
    latitude: p.latitude,
    longitude: p.longitude,
    place_id: p.placeId ?? null,
    is_default: (count ?? 0) === 0, // first profile becomes the default
  };
  const { data, error } = await db.from("birth_profiles").insert(row).select("*").single();
  if (error) throw fromDbError(error, "birth profile");
  return data;
}

export async function updateBirthProfile(db: Db, id: string, input: unknown): Promise<BirthProfile> {
  const profileId = parse(Id, id);
  const p = parse(BirthProfilePatch, input);
  const patch: UpdateRow<"birth_profiles"> = {
    ...(p.profileName !== undefined && { profile_name: p.profileName }),
    ...(p.fullName !== undefined && { full_name: p.fullName ?? null }),
    ...(p.relationship !== undefined && { relationship: p.relationship }),
    ...(p.birthDate !== undefined && { birth_date: p.birthDate }),
    ...(p.birthTime !== undefined && { birth_time: p.birthTime }),
    ...(p.birthTimeAccuracy !== undefined && { birth_time_accuracy: p.birthTimeAccuracy }),
    ...(p.birthTimeFold !== undefined && { birth_time_fold: p.birthTimeFold ?? null }),
    ...(p.birthTimezone !== undefined && { birth_timezone: p.birthTimezone }),
    ...(p.birthPlace !== undefined && { birth_place: p.birthPlace }),
    ...(p.latitude !== undefined && { latitude: p.latitude }),
    ...(p.longitude !== undefined && { longitude: p.longitude }),
    ...(p.placeId !== undefined && { place_id: p.placeId ?? null }),
  };
  const { data, error } = await db.from("birth_profiles").update(patch).eq("id", profileId).select("*").maybeSingle();
  if (error) throw fromDbError(error, "birth profile");
  if (!data) throw new ServiceError("not_found", "birth profile not found");
  // Saved charts keep their own input snapshot + fingerprint, so stale charts are detectable
  // and a fresh calculation is stored under a new cache key.
  return data;
}

export async function deleteBirthProfile(db: Db, id: string): Promise<void> {
  const profileId = parse(Id, id);
  const { data, error } = await db.from("birth_profiles").delete().eq("id", profileId).select("id");
  if (error) throw fromDbError(error, "birth profile");
  if (!data.length) throw new ServiceError("not_found", "birth profile not found");
}

export async function setDefaultBirthProfile(db: Db, id: string): Promise<void> {
  const profileId = parse(Id, id);
  const { error } = await db.rpc("set_default_birth_profile", { p_profile_id: profileId });
  if (error) throw fromDbError(error, "birth profile");
}
