import { SiteFooter, SiteHeader } from "@/components/site-chrome";

export function LegalPage({
  title,
  draft,
  children,
}: {
  title: string;
  draft?: boolean;
  children: React.ReactNode;
}) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-3xl px-5 py-20 sm:px-8">
        <h1 className="font-display text-4xl font-light sm:text-5xl">{title}</h1>
        {draft && (
          <p role="note" className="mt-6 rounded-lg border border-gold-400/40 bg-gold-400/10 px-4 py-3 text-sm text-gold-300">
            Draft — this document has not yet been reviewed by a qualified legal professional and
            will be finalised before Astryva launches commercially.
          </p>
        )}
        <div className="mt-10 space-y-5 leading-relaxed text-mist-400 [&_h2]:mt-10 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:text-ivory-50 [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-ivory-50">
          {children}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
