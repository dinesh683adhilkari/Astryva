import Link from "next/link";
import { Suspense } from "react";

import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/server/auth";

const NAV = [
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#features", label: "Features" },
  { href: "/#plans", label: "Plans" },
  { href: "/#faq", label: "FAQ" },
];

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-display text-xl tracking-[0.18em] text-ivory-50 ${className}`}>
      ASTRYVA
    </span>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-night-900/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Link href="/" aria-label="Astryva home">
          <Wordmark />
        </Link>
        <nav aria-label="Primary" className="hidden gap-8 text-sm text-mist-400 md:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="transition-colors hover:text-ivory-50">
              {n.label}
            </Link>
          ))}
        </nav>
        <Suspense fallback={<div className="h-8 w-36" aria-hidden="true" />}>
          <HeaderAccount />
        </Suspense>
      </div>
    </header>
  );
}

/** Signed-in state is verified on the server (getClaims), never read from client storage. */
async function HeaderAccount() {
  const user = await getCurrentUser(await createClient());
  if (user) {
    return (
      <Link
        href="/settings/profile"
        className="rounded-full border border-gold-400/60 px-4 py-1.5 text-sm text-gold-300 transition-colors hover:bg-gold-400 hover:text-night-900"
      >
        Your account
      </Link>
    );
  }
  return (
    <div className="flex items-center gap-4 sm:gap-5">
      <Link href="/login" className="text-sm text-mist-400 transition-colors hover:text-ivory-50">
        Sign in
      </Link>
      <Link
        href="/signup"
        className="rounded-full border border-gold-400/60 px-4 py-1.5 text-sm text-gold-300 transition-colors hover:bg-gold-400 hover:text-night-900"
      >
        Create account
      </Link>
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-white/5">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="space-y-3">
          <Wordmark className="text-lg" />
          <p className="max-w-sm text-sm leading-relaxed text-mist-400">
            Astrology is a traditional interpretive practice. It is not a scientifically established
            method of prediction, and it is not a substitute for medical, legal, financial or
            psychological advice.
          </p>
        </div>
        <nav aria-label="Product" className="space-y-2 text-sm">
          <p className="font-mono text-xs uppercase tracking-widest text-mist-400">Product</p>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="block text-ivory-50/80 hover:text-ivory-50">
              {n.label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Legal" className="space-y-2 text-sm">
          <p className="font-mono text-xs uppercase tracking-widest text-mist-400">Legal</p>
          <Link href="/legal/disclaimer" className="block text-ivory-50/80 hover:text-ivory-50">Astrology & AI disclaimer</Link>
          <Link href="/legal/privacy" className="block text-ivory-50/80 hover:text-ivory-50">Privacy policy (draft)</Link>
          <Link href="/legal/terms" className="block text-ivory-50/80 hover:text-ivory-50">Terms of service (draft)</Link>
        </nav>
      </div>
      <p className="border-t border-white/5 py-5 text-center text-xs text-mist-400">
        © Astryva
      </p>
    </footer>
  );
}
