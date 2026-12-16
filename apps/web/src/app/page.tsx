import Link from "next/link";
import { Suspense } from "react";

import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { SkyNow } from "@/components/sky-now";
import { SkyWheel } from "@/components/sky-wheel";

const STEPS = [
  {
    n: "01",
    title: "Your birth moment, resolved exactly",
    body: "Date, time and place become a single instant in UTC using the historical timezone rules in force on your birth date — Nepal's 1986 change from +5:30 to +5:45 included. Ambiguous clock times are flagged, never guessed.",
  },
  {
    n: "02",
    title: "Calculated from NASA JPL ephemerides",
    body: "Planetary positions come from JPL's DE440 ephemeris, converted to the sidereal zodiac with the Lahiri ayanamsa. Lagna, houses, nakshatras, divisional charts and Vimshottari dasha are computed — and every chart records the settings used, so it can be reproduced.",
  },
  {
    n: "03",
    title: "Explained, never invented",
    body: "The AI guide receives your calculated chart as structured facts. It interprets them in plain language, shows which placements a statement rests on, and separates calculation from interpretation.",
  },
];

const FEATURES = [
  { title: "Janma Kundali", body: "North and South Indian chart styles, planetary degrees, retrogrades, house lordship and graha drishti." },
  { title: "Nakshatra & pada", body: "The lunar mansion of every graha and of the lagna, with its ruling planet." },
  { title: "Vimshottari dasha", body: "Mahadasha, antardasha and pratyantardasha timelines, with the periods active today." },
  { title: "Divisional charts", body: "Navamsa (D9), Dasamsa (D10) and other vargas derived with Parashari rules." },
  { title: "Panchang", body: "Tithi, vara, nakshatra, yoga, karana, sunrise and sunset for your location." },
  { title: "AI astrology guide", body: "Ask about career, relationships or a dasha period, and follow up — grounded in your own chart." },
];

const FAQ = [
  {
    q: "Is astrology scientifically proven?",
    a: "No. The planetary positions Astryva calculates are astronomically accurate, but astrological interpretation is a traditional practice, not an established predictive science. Treat readings as reflective guidance, and consult qualified professionals for medical, legal, financial or mental-health decisions.",
  },
  {
    q: "Which astrology system does Astryva use?",
    a: "Vedic astrology (Jyotish) with the sidereal zodiac. The default ayanamsa is Lahiri (Chitrapaksha), houses are whole-sign, and Rahu/Ketu use the mean node. These conventions are shown with every chart.",
  },
  {
    q: "What if I don't know my exact birth time?",
    a: "You can still record your birth details and mark the time as approximate. The ascendant and houses change roughly every two hours, so Astryva tells you which results depend on the birth time.",
  },
  {
    q: "Does the AI make up planetary positions?",
    a: "No. All positions, dashas and divisional charts come from the calculation engine. The AI only explains data it is given, and says so when information is missing.",
  },
  {
    q: "Who can see my birth details?",
    a: "Only you. Birth data is private to your account, isolated at the database level, and you can export or delete it at any time.",
  },
];

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        {/* Hero */}
        <section className="starfield relative overflow-hidden">
          <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-16 sm:px-8 md:grid-cols-[1.1fr_1fr] md:pt-24">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-400">Vedic astrology · AI guidance</p>
              <h1 className="mt-6 font-display text-[2.6rem] leading-[1.05] font-light text-ivory-50 sm:text-6xl">
                Your chart, calculated with precision.
                <span className="block italic text-gold-300">Explained with care.</span>
              </h1>
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-mist-400">
                Astryva computes your Janma Kundali from astronomical data, then helps you
                understand it through a thoughtful AI astrology guide — one that never invents
                what it hasn&apos;t calculated.
              </p>
              <div className="mt-9 flex flex-wrap gap-4">
                <Link
                  href="/signup"
                  className="rounded-full bg-gold-400 px-6 py-3 text-sm font-medium text-night-900 transition-colors hover:bg-gold-300"
                >
                  Create your account
                </Link>
                <Link
                  href="#how-it-works"
                  className="rounded-full border border-white/15 px-6 py-3 text-sm text-ivory-50 transition-colors hover:border-white/40"
                >
                  See how it works
                </Link>
              </div>
            </div>
            <Suspense
              fallback={
                <div className="mx-auto w-full max-w-md animate-pulse opacity-40" aria-busy="true">
                  <SkyWheel planets={[]} title="Loading the current sky" />
                </div>
              }
            >
              <SkyNow />
            </Suspense>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="scroll-mt-20 border-t border-white/5">
          <div className="mx-auto max-w-6xl px-5 py-24 sm:px-8">
            <h2 className="max-w-2xl font-display text-4xl font-light leading-tight sm:text-5xl">
              Calculation first. <span className="italic text-gold-300">Interpretation second.</span>
            </h2>
            <ol className="mt-16 grid gap-12 md:grid-cols-3">
              {STEPS.map((s) => (
                <li key={s.n} className="border-t border-gold-400/40 pt-6">
                  <span className="font-mono text-sm text-gold-400">{s.n}</span>
                  <h3 className="mt-3 font-display text-2xl leading-snug">{s.title}</h3>
                  <p className="mt-4 leading-relaxed text-mist-400">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-20 bg-night-800/60">
          <div className="mx-auto grid max-w-6xl gap-14 px-5 py-24 sm:px-8 md:grid-cols-[0.8fr_1.2fr]">
            <div>
              <h2 className="font-display text-4xl font-light leading-tight sm:text-5xl">
                The depth of Jyotish, <span className="italic text-lavender-300">made readable.</span>
              </h2>
              <p className="mt-6 leading-relaxed text-mist-400">
                Traditional calculations are presented with their sources and conventions, so you
                can see what was computed and how it was interpreted.
              </p>
            </div>
            <dl className="grid gap-x-10 gap-y-10 sm:grid-cols-2">
              {FEATURES.map((f) => (
                <div key={f.title}>
                  <dt className="font-display text-xl text-ivory-50">{f.title}</dt>
                  <dd className="mt-2 leading-relaxed text-mist-400">{f.body}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Plans */}
        <section id="plans" className="scroll-mt-20 border-t border-white/5">
          <div className="mx-auto max-w-6xl px-5 py-24 sm:px-8">
            <h2 className="font-display text-4xl font-light sm:text-5xl">Plans</h2>
            <p className="mt-4 max-w-xl text-mist-400">
              Start free. Pricing for paid plans will be announced at launch.
            </p>
            <div className="mt-14 grid divide-y divide-white/10 border-y border-white/10 md:grid-cols-3 md:divide-x md:divide-y-0">
              {[
                { name: "Free", items: ["Birth chart and planetary positions", "Daily general horoscope", "A limited number of AI questions"] },
                { name: "Premium", items: ["Detailed chart interpretations", "Personalised horoscopes", "More AI conversations", "Downloadable reports"] },
                { name: "Pro", items: ["Higher AI allowance", "Advanced reports", "Additional birth profiles", "Compatibility analysis"] },
              ].map((plan) => (
                <div key={plan.name} className="px-0 py-8 md:px-8">
                  <h3 className="font-display text-2xl text-gold-300">{plan.name}</h3>
                  <ul className="mt-5 space-y-2.5 text-mist-400">
                    {plan.items.map((i) => (
                      <li key={i} className="flex gap-3">
                        <span aria-hidden className="mt-2.5 h-px w-3 shrink-0 bg-gold-400/70" />
                        {i}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 bg-night-800/60">
          <div className="mx-auto max-w-3xl px-5 py-24 sm:px-8">
            <h2 className="font-display text-4xl font-light sm:text-5xl">Questions</h2>
            <div className="mt-12 divide-y divide-white/10 border-y border-white/10">
              {FAQ.map((f) => (
                <details key={f.q} className="group py-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 font-display text-xl">
                    {f.q}
                    <span aria-hidden className="text-gold-400 transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-4 leading-relaxed text-mist-400">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
