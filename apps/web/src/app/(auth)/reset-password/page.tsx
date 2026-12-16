import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AuthHeading, FormSkeleton } from "@/components/auth/auth-heading";
import { ResetPasswordForm } from "@/components/auth/auth-forms";
import { createClient } from "@/lib/supabase/server";
import { getVerifiedClaims, isRecentLinkSession } from "@/server/auth";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <>
          <AuthHeading eyebrow="Account recovery" title="Choose a new password" />
          <FormSkeleton />
        </>
      }
    >
      <ResetContent />
    </Suspense>
  );
}

/**
 * Only a session created from an e-mailed link within the last 15 minutes may set a password
 * here (checked again in the Server Action). Anyone else sees the expired-link state.
 */
async function ResetContent() {
  const db = await createClient();
  const claims = await getVerifiedClaims(db);

  if (!claims || !isRecentLinkSession(claims)) {
    return (
      <>
        <AuthHeading eyebrow="Account recovery" title="This link has expired">
          Password reset links work once and only for a short time. Request a fresh one and
          open it on this device.
        </AuthHeading>
        <Link
          href="/forgot-password"
          className="flex w-full items-center justify-center rounded-full bg-gold-400 px-6 py-3.5 text-sm font-medium text-night-900 transition-colors hover:bg-gold-300"
        >
          Request a new link
        </Link>
        <p className="pt-6 text-center text-sm text-mist-400">
          Know your password?{" "}
          <Link href="/login" className="text-gold-300 underline decoration-gold-400/40 underline-offset-4 hover:text-gold-400">
            Sign in
          </Link>
        </p>
      </>
    );
  }

  return (
    <>
      <AuthHeading eyebrow="Account recovery" title="Choose a new password">
        {claims.email ? (
          <>
            For <span className="text-ivory-50">{claims.email}</span>. You&apos;ll stay signed in here; other devices
            will be signed out.
          </>
        ) : (
          "You'll stay signed in here; other devices will be signed out."
        )}
      </AuthHeading>
      <ResetPasswordForm />
    </>
  );
}
