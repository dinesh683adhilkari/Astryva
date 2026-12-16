import type { Metadata } from "next";
import Link from "next/link";

import { AuthHeading } from "@/components/auth/auth-heading";
import { ResendVerificationForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false } };

/**
 * Shown after sign-up (and linked from sign-in when an address is unconfirmed). The address is
 * never placed in the URL, and the copy is the same whether or not an account exists.
 */
export default function VerifyEmailPage() {
  return (
    <>
      <AuthHeading eyebrow="One more step" title="Check your inbox">
        If the address you entered can be used for a new account, we&apos;ve sent it a confirmation
        link. Open it to finish setting up — it works once and expires after an hour.
      </AuthHeading>

      <ol className="mb-10 space-y-4 border-l border-gold-400/30 pl-5 text-sm leading-relaxed text-mist-400">
        <li>
          <span className="mr-2 font-mono text-gold-400">01</span>
          Look for an email from Astryva. It can take a minute or two to arrive.
        </li>
        <li>
          <span className="mr-2 font-mono text-gold-400">02</span>
          Not there? Check spam or promotions, and confirm the address was typed correctly.
        </li>
        <li>
          <span className="mr-2 font-mono text-gold-400">03</span>
          Already confirmed? You can{" "}
          <Link href="/login" className="text-gold-300 underline decoration-gold-400/40 underline-offset-4 hover:text-gold-400">
            sign in
          </Link>{" "}
          now.
        </li>
      </ol>

      <h2 className="mb-4 font-display text-xl text-ivory-50">Send a new link</h2>
      <ResendVerificationForm />
    </>
  );
}
