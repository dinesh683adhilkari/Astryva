import type { Metadata } from "next";
import { Suspense } from "react";

import { SendResetLinkForm } from "@/components/account/account-actions";
import { ProfileForm } from "@/components/account/profile-form";
import { FormSkeleton } from "@/components/auth/auth-heading";
import { Notice } from "@/components/auth/form-controls";
import { countryOptions, timeZoneOptions } from "@/lib/geo/countries";
import { signOutAction } from "@/server/actions/auth";
import { requirePageUser } from "@/server/auth";
import { getMyProfile } from "@/server/services/user-profile";

export const metadata: Metadata = { title: "Profile", robots: { index: false } };

const NOTICES: Record<string, string> = {
  "password-updated": "Your password has been changed, and any other devices have been signed out.",
  "email-verified": "Your email address is confirmed. Welcome to Astryva.",
};

export default function ProfilePage({ searchParams }: PageProps<"/settings/profile">) {
  return (
    <div className="mx-auto w-full max-w-3xl px-5 pb-24 pt-12 sm:px-8 sm:pt-16">
      <header className="auth-rise mb-12 space-y-3">
        <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-400">Your account</p>
        <h1 className="font-display text-4xl font-light text-ivory-50 sm:text-5xl">Profile</h1>
      </header>
      <Suspense fallback={<FormSkeleton fields={6} />}>
        <ProfileContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const sectionClass = "auth-rise-late border-t border-white/10 pt-8";

async function ProfileContent({ searchParams }: Pick<PageProps<"/settings/profile">, "searchParams">) {
  const { db, user } = await requirePageUser("/settings/profile");
  const [profile, sp] = await Promise.all([getMyProfile(db, user.id), searchParams]);
  const notice = typeof sp.notice === "string" ? NOTICES[sp.notice] : undefined;
  const email = user.email ?? profile.email ?? "";

  return (
    <div className="space-y-14">
      {notice && <Notice tone="success">{notice}</Notice>}

      <section aria-labelledby="details-heading" className={sectionClass}>
        <div className="mb-8 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
          <h2 id="details-heading" className="font-display text-2xl text-ivory-50">Personal details</h2>
          <p className="text-sm text-mist-400">Only you can see these.</p>
        </div>
        <ProfileForm
          initial={{
            fullName: profile.full_name ?? "",
            username: profile.username ?? "",
            country: profile.country ?? "",
            timezone: profile.timezone ?? "",
            gender: profile.gender ?? "",
            dateOfBirth: profile.date_of_birth ?? "",
          }}
          countries={countryOptions()}
          timeZones={timeZoneOptions()}
          today={new Date().toISOString().slice(0, 10)}
        />
      </section>

      <section aria-labelledby="security-heading" className={sectionClass}>
        <h2 id="security-heading" className="mb-8 font-display text-2xl text-ivory-50">Sign-in &amp; security</h2>
        <dl className="mb-8 grid gap-1">
          <dt className="text-sm font-medium text-ivory-50/90">Email</dt>
          <dd className="font-mono text-sm text-mist-400">{email}</dd>
        </dl>
        <h3 className="mb-2 text-sm font-medium text-ivory-50/90">Password</h3>
        <p className="mb-4 max-w-prose text-sm leading-relaxed text-mist-400">
          To change your password, we&apos;ll email you a single-use link. Opening it proves the
          request came from you.
        </p>
        <SendResetLinkForm email={email} />
      </section>

      <section aria-labelledby="sessions-heading" className={sectionClass}>
        <h2 id="sessions-heading" className="mb-3 font-display text-2xl text-ivory-50">Sessions</h2>
        <p className="mb-6 max-w-prose text-sm leading-relaxed text-mist-400">
          Signed in on a shared or lost device? Signing out everywhere ends every session,
          including this one.
        </p>
        <div className="flex flex-wrap gap-3">
          <form action={signOutAction}>
            <input type="hidden" name="scope" value="local" />
            <button className="rounded-full border border-white/15 px-5 py-2.5 text-sm text-ivory-50 transition-colors hover:border-white/40">
              Sign out
            </button>
          </form>
          <form action={signOutAction}>
            <input type="hidden" name="scope" value="global" />
            <button className="rounded-full border border-danger-400/40 px-5 py-2.5 text-sm text-danger-400 transition-colors hover:border-danger-400 hover:bg-danger-400/10">
              Sign out everywhere
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
