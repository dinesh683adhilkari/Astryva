"use client";

export default function SettingsError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto max-w-xl px-5 py-24 text-center sm:px-8">
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-400">Something went wrong</p>
      <h1 className="mt-4 font-display text-3xl font-light">We couldn&apos;t load your account.</h1>
      <p className="mt-4 text-mist-400">This is usually temporary. Please try again.</p>
      <button
        onClick={reset}
        className="mt-8 rounded-full bg-gold-400 px-6 py-3 text-sm font-medium text-night-900 transition-colors hover:bg-gold-300"
      >
        Try again
      </button>
    </div>
  );
}
