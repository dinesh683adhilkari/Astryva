"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";

import { IDLE } from "@/lib/auth/action-state";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/auth/password-policy";
import {
  forgotPasswordAction,
  resendVerificationAction,
  resetPasswordAction,
  signInAction,
  signInWithGoogleAction,
  signUpAction,
} from "@/server/actions/auth";

import { FormMessage, PasswordField, SubmitButton, TextField } from "./form-controls";

const linkClass = "text-gold-300 underline decoration-gold-400/40 underline-offset-4 transition-colors hover:text-gold-400 hover:decoration-gold-400";

/** Live, non-blocking feedback while choosing a password. The server re-validates. */
function PasswordHint({ value }: { value: string }) {
  if (value.length === 0) return <>At least {PASSWORD_MIN} characters. A short phrase is easier to remember and harder to guess.</>;
  if (value.length < PASSWORD_MIN) return <>{PASSWORD_MIN - value.length} more character{PASSWORD_MIN - value.length === 1 ? "" : "s"} to go.</>;
  if (value.length > PASSWORD_MAX) return <>That&apos;s longer than {PASSWORD_MAX} characters.</>;
  return <span className="text-success-400">Length looks good.</span>;
}

function NewPasswordFields({ errors }: { errors?: Record<string, string> }) {
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const mismatch = confirm.length > 0 && confirm !== pw;
  return (
    <>
      <PasswordField
        name="password"
        label="Password"
        autoComplete="new-password"
        required
        value={pw}
        onChange={(e) => setPw(e.target.value)}
        error={errors?.password}
        hint={<PasswordHint value={pw} />}
      />
      <PasswordField
        name="confirmPassword"
        label="Confirm password"
        autoComplete="new-password"
        required
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        error={errors?.confirmPassword}
        hint={mismatch ? "These don't match yet." : undefined}
      />
    </>
  );
}

export function LoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState(signInAction, IDLE);
  return (
    <form action={action} noValidate className="space-y-5">
      <FormMessage state={state} />
      {state.code === "email_not_confirmed" && (
        <p className="text-sm text-mist-400">
          Didn&apos;t get it? <Link href="/verify-email" className={linkClass}>Send a new confirmation link</Link>.
        </p>
      )}
      {next && <input type="hidden" name="next" value={next} />}
      <TextField
        name="email"
        label="Email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        required
        defaultValue={state.values?.email}
        error={state.fieldErrors?.email}
      />
      <PasswordField
        name="password"
        label="Password"
        autoComplete="current-password"
        required
        error={state.fieldErrors?.password}
        trailingLabel={
          <Link href="/forgot-password" className="text-xs text-mist-400 underline-offset-4 hover:text-gold-300 hover:underline">
            Forgot password?
          </Link>
        }
      />
      <SubmitButton pendingLabel="Signing in…">Sign in</SubmitButton>
    </form>
  );
}

export function SignupForm({ next }: { next?: string }) {
  const [state, action] = useActionState(signUpAction, IDLE);
  return (
    <form action={action} noValidate className="space-y-5">
      <FormMessage state={state} />
      {next && <input type="hidden" name="next" value={next} />}
      <TextField
        name="fullName"
        label="Name"
        optional
        autoComplete="name"
        maxLength={120}
        defaultValue={state.values?.fullName}
        error={state.fieldErrors?.fullName}
      />
      <TextField
        name="email"
        label="Email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        required
        defaultValue={state.values?.email}
        error={state.fieldErrors?.email}
        hint="We'll send a link to confirm it's yours."
      />
      <NewPasswordFields errors={state.fieldErrors} />
      <SubmitButton pendingLabel="Creating your account…">Create account</SubmitButton>
      <p className="text-xs leading-relaxed text-mist-400">
        By creating an account you agree to the <Link href="/legal/terms" className={linkClass}>terms</Link> and{" "}
        <Link href="/legal/privacy" className={linkClass}>privacy policy</Link>, and understand that astrology is{" "}
        <Link href="/legal/disclaimer" className={linkClass}>interpretive guidance</Link>, not a prediction.
      </p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action] = useActionState(forgotPasswordAction, IDLE);
  return (
    <form action={action} noValidate className="space-y-5">
      <FormMessage state={state} />
      <TextField
        name="email"
        label="Email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        required
        defaultValue={state.values?.email}
        error={state.fieldErrors?.email}
      />
      <SubmitButton pendingLabel="Sending…">{state.status === "success" ? "Send again" : "Send reset link"}</SubmitButton>
    </form>
  );
}

export function ResetPasswordForm() {
  const [state, action] = useActionState(resetPasswordAction, IDLE);
  return (
    <form action={action} noValidate className="space-y-5">
      <FormMessage state={state} />
      {state.code === "link_expired" && (
        <p className="text-sm">
          <Link href="/forgot-password" className={linkClass}>Request a new reset link</Link>
        </p>
      )}
      <NewPasswordFields errors={state.fieldErrors} />
      <SubmitButton pendingLabel="Saving…">Set new password</SubmitButton>
    </form>
  );
}

export function ResendVerificationForm() {
  const [state, action] = useActionState(resendVerificationAction, IDLE);
  return (
    <form action={action} noValidate className="space-y-5">
      <FormMessage state={state} />
      <TextField
        name="email"
        label="Email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        required
        defaultValue={state.values?.email}
        error={state.fieldErrors?.email}
      />
      <SubmitButton pendingLabel="Sending…">Resend confirmation link</SubmitButton>
    </form>
  );
}

function GoogleSubmit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="flex w-full items-center justify-center gap-3 rounded-full border border-white/15 px-6 py-3 text-sm text-ivory-50 transition-colors hover:border-white/40 hover:bg-white/5 disabled:cursor-wait disabled:opacity-60"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4">
        <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z" />
      </svg>
      {pending ? "Redirecting to Google…" : "Continue with Google"}
    </button>
  );
}

export function GoogleSignInForm({ next }: { next?: string }) {
  return (
    <form action={signInWithGoogleAction}>
      {next && <input type="hidden" name="next" value={next} />}
      <GoogleSubmit />
    </form>
  );
}
