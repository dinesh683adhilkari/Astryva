import type { Metadata } from "next";
import Link from "next/link";

import { AuthHeading } from "@/components/auth/auth-heading";
import { ForgotPasswordForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Reset your password", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <>
      <AuthHeading eyebrow="Account recovery" title="Forgot your password?">
        Enter the email you signed up with and we&apos;ll send a link to choose a new password.
      </AuthHeading>
      <ForgotPasswordForm />
      <p className="pt-8 text-center text-sm text-mist-400">
        Remembered it?{" "}
        <Link href="/login" className="text-gold-300 underline decoration-gold-400/40 underline-offset-4 hover:text-gold-400">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
