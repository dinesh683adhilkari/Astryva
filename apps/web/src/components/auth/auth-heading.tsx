import type { ReactNode } from "react";

export function AuthHeading({ eyebrow, title, children }: { eyebrow: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-8 space-y-3">
      <p className="font-mono text-[0.7rem] uppercase tracking-[0.3em] text-gold-400">{eyebrow}</p>
      <h1 className="font-display text-[2.1rem] font-light leading-tight text-ivory-50">{title}</h1>
      {children && <div className="leading-relaxed text-mist-400">{children}</div>}
    </div>
  );
}

/** Placeholder while request-time data (query string, session) streams in. */
export function FormSkeleton({ fields = 2 }: { fields?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading form" className="space-y-5">
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="space-y-2">
          <div className="h-4 w-20 animate-pulse rounded bg-white/5" />
          <div className="h-12 animate-pulse rounded-xl bg-white/5" />
        </div>
      ))}
      <div className="h-12 animate-pulse rounded-full bg-gold-400/20" />
    </div>
  );
}

export function OrDivider() {
  return (
    <div className="my-6 flex items-center gap-4 text-xs uppercase tracking-widest text-mist-400" role="separator">
      <span className="h-px flex-1 bg-white/10" />
      or
      <span className="h-px flex-1 bg-white/10" />
    </div>
  );
}
