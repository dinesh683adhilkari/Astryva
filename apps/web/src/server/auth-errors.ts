import "server-only";

import type { ActionState } from "@/lib/auth/action-state";

/** Minimal shape of supabase-js AuthError. */
export type AuthErrorLike = { code?: string; status?: number; message?: string; name?: string } | null | undefined;

export const RATE_LIMIT_MESSAGE = "Too many attempts. Please wait a few minutes and try again.";
export const GENERIC_ERROR_MESSAGE = "Something went wrong on our side. Please try again in a moment.";

export function isRateLimited(err: AuthErrorLike): boolean {
  return Boolean(err && (err.status === 429 || err.code?.startsWith("over_")));
}

/** Log an auth failure without user data (no e-mail, no password, no token). */
export function logAuthError(action: string, err: AuthErrorLike): void {
  console.error(`[auth] ${action} failed`, { code: err?.code ?? null, status: err?.status ?? null });
}

/** Errors about the chosen new password, mapped to the password field. */
export function passwordFieldError(err: AuthErrorLike): ActionState | null {
  if (err?.code === "weak_password") {
    return {
      status: "error",
      fieldErrors: { password: "That password is too easy to guess or has appeared in a data breach. Choose another." },
    };
  }
  if (err?.code === "same_password") {
    return { status: "error", fieldErrors: { password: "Choose a password different from your current one." } };
  }
  return null;
}
