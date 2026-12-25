import Link from "next/link";
import { breadcrumbJsonLd } from "@/lib/seo";

/** Structured data for search engines. `<` is escaped so text written by users cannot end the script. */
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

/** The path to this page. The last step is the page itself. */
export function Breadcrumbs({ trail }: { trail: Array<{ name: string; href: string }> }) {
  return (
    <>
      <JsonLd data={breadcrumbJsonLd(trail)} />
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-muted">
        <ol className="flex flex-wrap gap-x-1.5">
          {trail.map((t, i) => (
            <li key={t.href} className="flex min-w-0 gap-x-1.5">
              {i > 0 && <span aria-hidden>/</span>}
              {i < trail.length - 1 ? <Link href={t.href} className="hover:text-ink">{t.name}</Link> : <span aria-current="page" className="truncate text-ink">{t.name}</span>}
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}

/** Links to related pages, shown as chips. */
export function LinkChips({ title, links }: { title: string; links: Array<{ href: string; name: string; count?: number }> }) {
  if (!links.length) return null;
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-xl font-semibold">{title}</h2>
      <ul className="flex flex-wrap gap-2">
        {links.map((l) => <li key={l.href} className="min-w-0"><Link href={l.href} className="btn btn-secondary btn-sm max-w-full font-medium"><span className="truncate">{l.name}</span>{l.count !== undefined && <span className="text-muted">{l.count}</span>}</Link></li>)}
      </ul>
    </section>
  );
}
