import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";

export type LegalSection = { title: string; body: (string | string[])[]; link?: { href: string; label: string } };

/** Shared layout for legal pages: hero, sticky table of contents, numbered sections. */
export function LegalPage({ eyebrow, title, intro, updated, sections }: { eyebrow: string; title: string; intro: string; updated: string; sections: LegalSection[] }) {
  return (
    <MarketingLayout>
      <PageHero eyebrow={eyebrow} title={title} text={intro} />
      <section className="mx-auto grid max-w-6xl gap-10 px-5 pb-20 lg:grid-cols-[240px_1fr]">
        <aside className="hidden lg:block">
          <nav className="sticky top-24 space-y-1 text-sm">
            <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">Sommaire</p>
            {sections.map((s, i) => (
              <a key={s.title} href={`#s${i + 1}`} className="block rounded-lg px-2 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">{i + 1}. {s.title}</a>
            ))}
          </nav>
        </aside>
        <article className="min-w-0 space-y-6">
          <p className="text-sm text-muted-foreground">Dernière mise à jour : {updated}</p>
          {sections.map((s, i) => (
            <Reveal key={s.title} className="scroll-mt-24 rounded-2xl border p-6 md:p-8">
              <h2 id={`s${i + 1}`} className="scroll-mt-24 text-xl font-semibold md:text-2xl"><span className="mr-2 font-mono text-pink">{String(i + 1).padStart(2, "0")}</span>{s.title}</h2>
              <div className="mt-4 space-y-3 text-sm leading-relaxed text-muted-foreground md:text-base">
                {s.body.map((b, k) => Array.isArray(b)
                  ? <ul key={k} className="list-disc space-y-1.5 pl-5">{b.map((li) => <li key={li}>{li}</li>)}</ul>
                  : <p key={k}>{b}</p>)}
              </div>
              {s.link && <p className="mt-4"><a href={s.link.href} className="inline-flex items-center gap-2 text-sm font-semibold text-primary underline underline-offset-4 hover:text-foreground">{s.link.label}</a></p>}
            </Reveal>
          ))}
          <p className="text-sm text-muted-foreground">Contact : <a className="font-medium text-foreground underline" href="mailto:contact@eloogo.app">contact@eloogo.app</a> · <a className="font-medium text-foreground underline" href="https://eloogo.app">https://eloogo.app</a></p>
        </article>
      </section>
    </MarketingLayout>
  );
}
