import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AuthHeading, FormSkeleton, OAuthSetupHint, OrDivider } from "@/components/auth/auth-heading";
import { GoogleSignInForm, SignupForm } from "@/components/auth/auth-forms";
import { safeNextPath } from "@/lib/auth/redirect";
import { getEnabledOAuthProviders } from "@/server/auth-providers";

export const metadata: Metadata = { title: "Create your account" };

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <>
      <AuthHeading eyebrow="Begin" title="Create your account">
        Save birth charts, return to your readings, and keep your details private to you.
      </AuthHeading>
      <Suspense fallback={<FormSkeleton fields={4} />}>
        <SignupContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function SignupContent({ searchParams }: Pick<PageProps<"/signup">, "searchParams">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? safeNextPath(sp.next) : undefined;
  const providers = await getEnabledOAuthProviders();
  return (
    <div className="space-y-5">
      {providers.includes("google") ? (
        <>
          <GoogleSignInForm next={next} />
          <OrDivider />
        </>
      ) : (
        <OAuthSetupHint />
      )}
      <SignupForm next={next} />
      <p className="pt-3 text-center text-sm text-mist-400">
        Already have an account?{" "}
        <Link
          href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}
          className="text-gold-300 underline decoration-gold-400/40 underline-offset-4 hover:text-gold-400"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
