import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AuthHeading, FormSkeleton, OAuthSetupHint, OrDivider } from "@/components/auth/auth-heading";
import { GoogleSignInForm, LoginForm } from "@/components/auth/auth-forms";
import { Notice } from "@/components/auth/form-controls";
import { safeNextPath } from "@/lib/auth/redirect";
import { getEnabledOAuthProviders } from "@/server/auth-providers";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

/** Copy for ?error= codes set by /auth/callback and the OAuth action. Unknown codes are ignored. */
const ERRORS: Record<string, string> = {
  link_expired: "That link has expired or was already used. Request a new one below.",
  link_invalid: "That link isn't valid. Request a new one, or sign in.",
  link_other_browser:
    "That link has expired, or was opened in a different browser from the one where you requested it. Request a new one and open it in this browser.",
  oauth_failed: "Google sign-in didn't complete. Please try again, or use your email and password.",
  provider_disabled: "That sign-in method isn't available.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <>
      <AuthHeading eyebrow="Welcome back" title="Sign in to Astryva" />
      <Suspense fallback={<FormSkeleton />}>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function LoginContent({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const sp = await searchParams;
  const rawNext = typeof sp.next === "string" ? sp.next : undefined;
  const next = rawNext ? safeNextPath(rawNext) : undefined;
  const error = typeof sp.error === "string" ? ERRORS[sp.error] : undefined;
  const signedOut = sp.signed_out;
  const providers = await getEnabledOAuthProviders();

  return (
    <div className="space-y-5">
      {error && <Notice tone="error">{error}</Notice>}
      {signedOut === "1" && <Notice tone="info">You&apos;ve signed out.</Notice>}
      {signedOut === "everywhere" && <Notice tone="info">You&apos;ve been signed out on every device.</Notice>}
      {rawNext && !error && !signedOut && <Notice tone="info">Please sign in to continue.</Notice>}

      {providers.includes("google") ? (
        <>
          <GoogleSignInForm next={next} />
          <OrDivider />
        </>
      ) : (
        <OAuthSetupHint />
      )}
      <LoginForm next={next} />
      <p className="pt-3 text-center text-sm text-mist-400">
        New to Astryva?{" "}
        <Link
          href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"}
          className="text-gold-300 underline decoration-gold-400/40 underline-offset-4 hover:text-gold-400"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
