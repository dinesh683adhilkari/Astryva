import "server-only";

import type { UserPreferences, UserProfile, UpdateRow } from "@/lib/db/types";
import { fromDbError, ServiceError } from "@/lib/errors";
import type { Db } from "@/lib/supabase/server";
import { parse, UserPreferencesPatch, UserProfilePatch } from "@/lib/validation";

/**
 * Account profile & preferences. All calls use the user-scoped client: RLS limits them to the
 * signed-in user's own row, and column grants block changes to e-mail / ids.
 * Rows are created by the on_auth_user_created trigger at sign-up.
 */

export async function getMyProfile(db: Db, userId: string): Promise<UserProfile> {
  const { data, error } = await db.from("user_profiles").select("*").eq("id", userId).maybeSingle();
  if (error) throw fromDbError(error, "user profile");
  if (!data) throw new ServiceError("not_found", "user profile not found");
  return data;
}

export async function updateMyProfile(db: Db, userId: string, input: unknown): Promise<UserProfile> {
  const p = parse(UserProfilePatch, input);
  const patch: UpdateRow<"user_profiles"> = {
    ...(p.fullName !== undefined && { full_name: p.fullName }),
    ...(p.username !== undefined && { username: p.username }),
    ...(p.avatarUrl !== undefined && { avatar_url: p.avatarUrl }),
    ...(p.dateOfBirth !== undefined && { date_of_birth: p.dateOfBirth }),
    ...(p.gender !== undefined && { gender: p.gender }),
    ...(p.country !== undefined && { country: p.country }),
    ...(p.timezone !== undefined && { timezone: p.timezone }),
  };
  const { data, error } = await db.from("user_profiles").update(patch).eq("id", userId).select("*").maybeSingle();
  if (error) throw fromDbError(error, "user profile");
  if (!data) throw new ServiceError("not_found", "user profile not found");
  return data;
}

export async function getMyPreferences(db: Db, userId: string): Promise<UserPreferences> {
  const { data, error } = await db.from("user_preferences").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw fromDbError(error, "user preferences");
  if (!data) throw new ServiceError("not_found", "user preferences not found");
  return data;
}

export async function updateMyPreferences(db: Db, userId: string, input: unknown): Promise<UserPreferences> {
  const p = parse(UserPreferencesPatch, input);
  const patch: UpdateRow<"user_preferences"> = {
    ...(p.preferredLanguage && { preferred_language: p.preferredLanguage }),
    ...(p.preferredAstrologySystem && { preferred_astrology_system: p.preferredAstrologySystem }),
    ...(p.preferredChartStyle && { preferred_chart_style: p.preferredChartStyle }),
    ...(p.notificationPreferences && { notification_preferences: p.notificationPreferences }),
    ...(p.themePreference && { theme_preference: p.themePreference }),
  };
  const { data, error } = await db.from("user_preferences").update(patch).eq("user_id", userId).select("*").maybeSingle();
  if (error) throw fromDbError(error, "user preferences");
  if (!data) throw new ServiceError("not_found", "user preferences not found");
  return data;
}
