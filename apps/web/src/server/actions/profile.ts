"use server";

import type { ActionState } from "@/lib/auth/action-state";
import { ServiceError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/server/auth";
import { updateMyProfile } from "@/server/services/user-profile";

const FIELDS = ["fullName", "username", "country", "timezone", "gender", "dateOfBirth"] as const;

/**
 * Update the signed-in user's own profile. The user id comes only from the verified session;
 * the form cannot name another user, and RLS + column grants enforce the same in the database
 * (no role/plan/e-mail columns are writable by users).
 */
export async function updateProfileAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const values: Record<string, string> = {};
  const input: Record<string, string | null> = {};
  for (const key of FIELDS) {
    const v = fd.get(key);
    if (typeof v !== "string") continue;
    const trimmed = key === "username" ? v.trim().toLowerCase() : v.trim();
    values[key] = trimmed;
    input[key] = trimmed === "" ? null : trimmed;
  }

  try {
    const db = await createClient();
    const user = await requireUser(db);
    await updateMyProfile(db, user.id, input);
    return { status: "success", message: "Profile saved.", values };
  } catch (e) {
    if (e instanceof ServiceError) {
      if (e.code === "unauthorized") {
        return { status: "error", code: "unauthorized", message: "Your session has ended. Please sign in again.", values };
      }
      if (e.code === "validation" && Array.isArray(e.details)) {
        const fieldErrors: Record<string, string> = {};
        for (const d of e.details as { path: string; message: string }[]) {
          const key = d.path || "form";
          fieldErrors[key] ??= key === "dateOfBirth" ? "Enter a real date between 1900 and today" : d.message;
        }
        return { status: "error", fieldErrors, values };
      }
      if (e.code === "conflict") {
        return { status: "error", fieldErrors: { username: "That username is taken" }, values };
      }
    }
    console.error("[profile] update failed", { code: e instanceof ServiceError ? e.code : "unknown" });
    return { status: "error", message: "We couldn't save your profile. Please try again.", values };
  }
}
