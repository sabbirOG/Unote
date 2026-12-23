import type { ReactNode } from "react";
import { getSettings } from "@/server/settings";
import { PageHeader } from "./ui";

export type PolicySection = { id: string; title: string; body: ReactNode };

/** A long rules page: the gist first, a list of sections to jump to, then the numbered text. */
export function PolicyPage({ title, intro, updated, short, sections }: {
  title: string; intro: string; updated: string; short: string[]; sections: PolicySection[];
}) {
  return (
    <article className="container-page pt-6">
      <PageHeader panel title={title} description={intro} />
      <div className="mx-auto mt-10 grid max-w-6xl gap-10 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label="On this page" className="hidden lg:block">
          <ol className="sticky top-24 max-h-[calc(100dvh-7rem)] space-y-0.5 overflow-y-auto text-sm">
            {sections.map((s, i) => <li key={s.id}><a href={`#${s.id}`} className="flex gap-2 rounded-xl px-3 py-1.5 text-muted hover:bg-brand-soft hover:text-ink"><span className="w-5 shrink-0 text-right tabular-nums">{i + 1}</span>{s.title}</a></li>)}
          </ol>
        </nav>
        <div className="min-w-0">
          <p className="text-sm text-muted">Last updated {updated}</p>
          <section aria-labelledby="short" className="mt-4 rounded-[2rem] bg-ink p-6 text-white sm:p-8">
            <h2 id="short" className="text-2xl font-semibold">The short version</h2>
            <ul className="mt-4 space-y-2.5">
              {short.map((line) => <li key={line} className="flex gap-3"><span className="mt-2.5 size-2 shrink-0 rounded-full bg-honey" aria-hidden />{line}</li>)}
            </ul>
            <p className="mt-5 text-sm text-white/70">This summary is here to help. The full text below is what counts.</p>
          </section>
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} className="policy mt-10 scroll-mt-24">
              <h2 className="text-2xl font-semibold sm:text-3xl"><span className="text-brand">{i + 1}.</span> {s.title}</h2>
              {s.body}
            </section>
          ))}
        </div>
      </div>
    </article>
  );
}

/** How to reach the people running the site, as set by an administrator. */
export async function ContactLine() {
  const { contactEmail } = await getSettings();
  return contactEmail
    ? <p>Write to <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.</p>
    : <p>Use the Report button on any resource or comment. Choose “Something else” and explain what you need.</p>;
}
