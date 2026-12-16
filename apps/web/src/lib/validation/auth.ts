import { z } from "zod";

/**
 * Auth form schemas (server-authoritative; forms mirror the rules for instant feedback).
 * Passwords: 8–72 characters (72 = bcrypt input limit used by Supabase Auth). Length is
 * favoured over composition rules (NIST SP 800-63B).
 */

import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/auth/password-policy";

export { PASSWORD_MAX, PASSWORD_MIN };

export const Email = z
  .string({ error: "Enter your email address" })
  .trim()
  .toLowerCase()
  .min(1, "Enter your email address")
  .max(254, "That email address is too long")
  .pipe(z.email({ error: "Enter a valid email address" }));

export const NewPassword = z
  .string({ error: "Choose a password" })
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters`)
  .refine((p) => p.trim().length > 0, "Password cannot be only spaces");

/** Login accepts whatever the user set; only basic bounds, to avoid leaking policy details. */
const CurrentPassword = z.string({ error: "Enter your password" }).min(1, "Enter your password").max(PASSWORD_MAX * 4);

export const SignUpInput = z
  .object({
    fullName: z.string().trim().max(120, "Use at most 120 characters").optional().transform((v) => v || undefined),
    email: Email,
    password: NewPassword,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, { message: "Passwords do not match", path: ["confirmPassword"] });

export const SignInInput = z.object({ email: Email, password: CurrentPassword });

export const EmailOnlyInput = z.object({ email: Email });

export const ResetPasswordInput = z
  .object({ password: NewPassword, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, { message: "Passwords do not match", path: ["confirmPassword"] });

/** Flatten Zod issues to the first message per field (for form display). */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}
