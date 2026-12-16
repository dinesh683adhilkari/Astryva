"use server";

import { redirect } from "next/navigation";

import type { ActionState } from "@/lib/auth/action-state";
import { safeNextPath } from "@/lib/auth/redirect";
import { getSiteUrl } from "@/lib/auth/site-url";
import { createClient } from "@/lib/supabase/server";
import {
  EmailOnlyInput,
  fieldErrors,
  ResetPasswordInput,
  SignInInput,
  SignUpInput,
} from "@/lib/validation/auth";
import { getVerifiedClaims, isRecentLinkSession } from "@/server/auth";
import {
  GENERIC_ERROR_MESSAGE,
  isRateLimited,
  logAuthError,
  passwordFieldError,
  RATE_LIMIT_MESSAGE,
} from "@/server/auth-errors";
import { getEnabledOAuthProviders } from "@/server/auth-providers";

/**
 * Authentication Server Actions. Every action validates its input on the server, never trusts a
 * client-supplied user id, and returns enumeration-safe messages: sign-up, forgot-password and
 * resend give the same response whether or not an account exists.
 */

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
};

async function callbackUrl(next?: string): Promise<string> {
  const site = await getSiteUrl();
  const url = new URL("/auth/callback", site);
  if (next) url.searchParams.set("next", safeNextPath(next));
  return url.toString();
}

export async function signUpAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const raw = {
    fullName: str(fd, "fullName"),
    email: str(fd, "email"),
    password: str(fd, "password"),
    confirmPassword: str(fd, "confirmPassword"),
  };
  const values = { fullName: raw.fullName ?? "", email: raw.email ?? "" };
  const parsed = SignUpInput.safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrors(parsed.error), values };

  const db = await createClient();
  const { data, error } = await db.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: await callbackUrl(str(fd, "next")),
      // Only a display name. Never used for authorization (user_metadata is user-editable).
      data: parsed.data.fullName ? { full_name: parsed.data.fullName } : {},
    },
  });

  if (error) {
    if (isRateLimited(error)) return { status: "error", message: RATE_LIMIT_MESSAGE, values };
    const pw = passwordFieldError(error);
    if (pw) return { ...pw, values };
    if (error.code === "email_address_invalid") {
      return { status: "error", fieldErrors: { email: "Enter a valid email address" }, values };
    }
    // user_already_exists (only when confirmations are off) falls through to the neutral
    // response so the form cannot be used to discover registered addresses.
    if (error.code !== "user_already_exists") {
      logAuthError("signUp", error);
      return { status: "error", message: GENERIC_ERROR_MESSAGE, values };
    }
  }
  // With "Confirm email" switched off in Supabase (development only), sign-up returns a session:
  // the user is signed in, so go straight on instead of asking them to check their inbox.
  if (!error && data?.session) redirect(safeNextPath(str(fd, "next")));
  // Existing confirmed e-mails come back without error and with no identities; Supabase sends
  // nothing new. The response is deliberately the same.
  redirect("/verify-email?sent=1");
}

export async function signInAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const raw = { email: str(fd, "email"), password: str(fd, "password") };
  const values = { email: raw.email ?? "" };
  const parsed = SignInInput.safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrors(parsed.error), values };

  const db = await createClient();
  const { error } = await db.auth.signInWithPassword(parsed.data);
  if (error) {
    if (isRateLimited(error)) return { status: "error", message: RATE_LIMIT_MESSAGE, values };
    if (error.code === "email_not_confirmed") {
      // Only reachable with the correct password, so it reveals nothing to an attacker.
      return {
        status: "error",
        code: "email_not_confirmed",
        message: "Please confirm your email address first. Check your inbox for the link we sent.",
        values,
      };
    }
    if (error.code !== "invalid_credentials") logAuthError("signIn", error);
    return {
      status: "error",
      code: "invalid_credentials",
      message: "That email and password combination is not correct.",
      values,
    };
  }
  redirect(safeNextPath(str(fd, "next")));
}

export async function signOutAction(fd: FormData): Promise<void> {
  const scope = str(fd, "scope") === "global" ? "global" : "local";
  const db = await createClient();
  const { error } = await db.auth.signOut({ scope });
  if (error) {
    logAuthError("signOut", error);
    // A global sign-out that failed server-side still clears this device's cookies.
    if (scope === "global") await db.auth.signOut({ scope: "local" });
  }
  redirect(`/login?signed_out=${scope === "global" ? "everywhere" : "1"}`);
}

export async function forgotPasswordAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const values = { email: str(fd, "email") ?? "" };
  const parsed = EmailOnlyInput.safeParse({ email: values.email });
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrors(parsed.error), values };

  const db = await createClient();
  const { error } = await db.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: await callbackUrl("/reset-password"),
  });
  if (error) {
    if (isRateLimited(error)) return { status: "error", message: RATE_LIMIT_MESSAGE, values };
    logAuthError("resetPasswordForEmail", error);
  }
  return {
    status: "success",
    message:
      "If an account exists for that address, we've sent a link to reset the password. It expires in one hour and works once.",
    values,
  };
}

export async function resetPasswordAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const db = await createClient();
  const claims = await getVerifiedClaims(db);
  if (!claims || !isRecentLinkSession(claims)) {
    return {
      status: "error",
      code: "link_expired",
      message: "This reset link has expired. Request a new one to choose a password.",
    };
  }

  const parsed = ResetPasswordInput.safeParse({
    password: str(fd, "password"),
    confirmPassword: str(fd, "confirmPassword"),
  });
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrors(parsed.error) };

  const { error } = await db.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (isRateLimited(error)) return { status: "error", message: RATE_LIMIT_MESSAGE };
    const pw = passwordFieldError(error);
    if (pw) return pw;
    logAuthError("updateUser(password)", error);
    return { status: "error", message: GENERIC_ERROR_MESSAGE };
  }

  // End every other session: whoever triggered the reset may not be the only one signed in.
  const { error: outErr } = await db.auth.signOut({ scope: "others" });
  if (outErr) logAuthError("signOut(others)", outErr);
  redirect("/settings/profile?notice=password-updated");
}

export async function resendVerificationAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const values = { email: str(fd, "email") ?? "" };
  const parsed = EmailOnlyInput.safeParse({ email: values.email });
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrors(parsed.error), values };

  const db = await createClient();
  const { error } = await db.auth.resend({
    type: "signup",
    email: parsed.data.email,
    options: { emailRedirectTo: await callbackUrl() },
  });
  if (error) {
    if (isRateLimited(error)) return { status: "error", message: RATE_LIMIT_MESSAGE, values };
    logAuthError("resend", error);
  }
  return {
    status: "success",
    message: "If that address has an unconfirmed account, a new confirmation link is on its way.",
    values,
  };
}

export async function signInWithGoogleAction(fd: FormData): Promise<void> {
  const enabled = await getEnabledOAuthProviders();
  if (!enabled.includes("google")) redirect("/login?error=provider_disabled");

  const db = await createClient();
  const { data, error } = await db.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: await callbackUrl(str(fd, "next")) },
  });
  if (error || !data?.url) {
    logAuthError("signInWithOAuth", error);
    redirect("/login?error=oauth_failed");
  }
  redirect(data.url);
}
