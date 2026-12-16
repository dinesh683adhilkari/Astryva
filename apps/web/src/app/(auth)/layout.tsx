import Link from "next/link";
import type { ReactNode } from "react";

import { Wordmark } from "@/components/site-chrome";
import { SkyWheel } from "@/components/sky-wheel";

/**
 * Shared frame for the signed-out flows: an editorial panel (desktop) beside a single, focused
 * form column. The empty wheel is decoration only — it carries no planetary data.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <aside className="starfield relative hidden overflow-hidden border-r border-white/5 bg-night-950 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-56 -left-56 w-[760px] opacity-35">
          <div className="auth-wheel">
            <SkyWheel planets={[]} title="" />
          </div>
        </div>
        <Link href="/" aria-label="Astryva home" className="relative w-fit">
          <Wordmark />
        </Link>
        <div className="relative max-w-md space-y-6 pb-24">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-400">Jyotish · your private sky</p>
          <p className="font-display text-4xl font-light leading-[1.1] text-ivory-50">
            Your birth chart is personal.
            <span className="block italic text-gold-300">So is your account.</span>
          </p>
          <p className="max-w-sm leading-relaxed text-mist-400">
            Birth details you save are visible only to you — isolated in the database, not just
            hidden in the interface — and you can delete them at any time.
          </p>
        </div>
      </aside>

      <div className="flex flex-1 flex-col">
        <header className="flex h-16 items-center justify-between px-5 sm:px-8 lg:justify-end">
          <Link href="/" aria-label="Astryva home" className="lg:hidden">
            <Wordmark className="text-lg" />
          </Link>
          <Link href="/" className="text-sm text-mist-400 transition-colors hover:text-ivory-50">
            <span aria-hidden="true">← </span>Back to Astryva
          </Link>
        </header>
        <main id="main" className="flex flex-1 items-start justify-center px-5 pb-16 pt-6 sm:px-8 sm:pt-12 lg:items-center lg:pt-0">
          <div className="auth-rise w-full max-w-[26rem]">{children}</div>
        </main>
        <footer className="flex flex-wrap justify-center gap-x-6 gap-y-2 px-5 pb-8 text-xs text-mist-400">
          <Link href="/legal/privacy" className="hover:text-ivory-50">Privacy</Link>
          <Link href="/legal/terms" className="hover:text-ivory-50">Terms</Link>
          <Link href="/legal/disclaimer" className="hover:text-ivory-50">Astrology &amp; AI disclaimer</Link>
        </footer>
      </div>
    </div>
  );
}
