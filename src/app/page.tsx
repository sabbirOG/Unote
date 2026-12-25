import { and, asc, desc, eq } from "drizzle-orm";
import { ArrowRight, Check, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { NoteGrid } from "@/components/note-card";
import { JsonLd } from "@/components/seo";
import { ToolCards } from "@/components/tool-cards";
import { db, schema } from "@/db";
import { absolute, pageMeta, SITE } from "@/lib/seo";
import { formatCount } from "@/lib/utils";
import { departmentCounts, platformStats, selectCards, subjectCounts, universityCounts } from "@/server/queries";
import { getUser } from "@/server/auth";

const { notes } = schema;

function SectionTitle({ title, href, link }: { title: string; href?: string; link?: string }) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      <h2 className="text-3xl font-semibold sm:text-4xl">{title}</h2>
      {href && <Link href={href} className="link flex shrink-0 items-center gap-1 text-sm">{link}<ArrowRight className="size-4" /></Link>}
    </div>
  );
}

const TITLE = "Free university lecture notes and past papers in Bangladesh";
const DESCRIPTION = "Find, preview and share free lecture notes, past papers and summaries by university, subject and course code. Write your own in the browser.";

export const metadata: Metadata = { ...pageMeta({ title: TITLE, description: DESCRIPTION, path: "/" }), title: { absolute: `${TITLE} · ${SITE}` } };

export default async function HomePage() {
  const approved = eq(notes.status, "approved");
  const [stats, featured, recent, subjects, universities, departments, categories] = await Promise.all([
    platformStats(),
    selectCards().where(and(approved, eq(notes.featured, true))).orderBy(desc(notes.createdAt)).limit(3),
    selectCards().where(approved).orderBy(desc(notes.createdAt)).limit(6),
    subjectCounts(),
    universityCounts(),
    departmentCounts(),
    db.select().from(schema.categories).orderBy(asc(schema.categories.name)),
  ]);
  const user = await getUser();
  const mine = universities.find((u) => u.id === user?.universityId);
  const fromMine = mine ? await selectCards().where(and(approved, eq(notes.universityId, mine.id))).orderBy(desc(notes.createdAt)).limit(3) : [];
  const popular = subjects.filter((s) => s.count > 0).slice(0, 8);

  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@graph": [
        { "@type": "Organization", "@id": absolute("/#organization"), name: SITE, url: absolute("/"), logo: absolute("/icon.svg") },
        { "@type": "WebSite", "@id": absolute("/#website"), name: SITE, url: absolute("/"), description: DESCRIPTION, inLanguage: "en", publisher: { "@id": absolute("/#organization") } },
      ] }} />
      <div className="container-page pt-6">
        {/* Mirrors the footer panel, with search in place of its button. No fade: it would delay the first thing people see. */}
        <section className="panel overflow-hidden text-center">
          <div className="px-4 pt-16 sm:pt-28">
            <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-6xl">Good notes deserve a second reader.</h1>
            <p className="mx-auto mt-5 max-w-2xl text-balance text-muted sm:text-lg">Find lecture notes, past papers and summaries for your course.</p>
            <form action="/notes" role="search" className="mx-auto mt-8 flex max-w-xl items-center gap-2 rounded-full bg-surface p-1.5 shadow-lg focus-within:outline-2 focus-within:outline-ink">
              <Search className="ml-3 size-5 shrink-0 text-muted" aria-hidden />
              <input type="search" name="q" className="min-w-0 flex-1 bg-transparent py-2 outline-none placeholder:text-muted/85" placeholder="Course code, subject or topic" aria-label="Search academic resources" maxLength={100} />
              <button className="btn btn-dark min-h-12 px-6">Search</button>
            </form>
            <ul className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-muted">
              {["Free to use", "Preview before you download", `${formatCount(stats.universities)} universities`].map((t) => <li key={t} className="flex items-center gap-1.5"><Check className="size-3.5" aria-hidden />{t}</li>)}
            </ul>
          </div>
          <svg viewBox="0 0 1000 135" className="mx-auto mt-12 block w-[94%] sm:mt-24" aria-hidden="true">
            <text x="0" y="146" textLength="1000" lengthAdjust="spacingAndGlyphs" fontSize="180" fontWeight="800" letterSpacing="-6" fill="var(--color-honey)">
              Notes<tspan fill="#f59300">for</tspan>Notes
            </text>
          </svg>
        </section>

        <ToolCards />
      </div>

      <div className="container-page space-y-20 pt-20">
        {user && (
          <section>
            <SectionTitle title={mine ? `From ${mine.name}` : "Notes from your university"} href={mine && `/universities/${mine.slug}`} link="See all" />
            {fromMine.length ? <NoteGrid notes={fromMine} /> : mine
              ? <p className="card p-10 text-center text-muted">No notes from your university yet. <Link href="/upload" className="link">Share the first one</Link>.</p>
              : <p className="card p-10 text-center text-muted"><Link href="/dashboard/settings" className="link">Choose your university</Link> to see notes from your classmates.</p>}
          </section>
        )}

        {featured.length > 0 && (
          <section>
            <SectionTitle title="Featured notes" href="/notes?sort=popular" link="Most popular" />
            <NoteGrid notes={featured} />
          </section>
        )}

        <section>
          <SectionTitle title="Recently uploaded" href="/notes" link="See all" />
          {recent.length ? <NoteGrid notes={recent} /> : (
            <p className="card p-10 text-center text-muted">No resources yet. <Link href="/upload" className="link">Upload the first one</Link>.</p>
          )}
        </section>

        {popular.length > 0 && (
          <section>
            <SectionTitle title="Popular subjects" href="/subjects" link="All subjects" />
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {popular.map((s) => (
                <li key={s.slug}>
                  <Link href={`/subjects/${s.slug}`} className="card flex h-full flex-col p-5 transition-colors hover:border-marker hover:bg-brand-soft">
                    <span className="font-semibold">{s.name}</span>
                    <span className="text-sm text-muted">{s.count} resource{s.count !== 1 && "s"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <SectionTitle title="Start from where you study" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {[
              { title: "Universities", all: "/universities", items: universities.slice(0, 5).map((u) => ({ href: `/universities/${u.slug}`, name: u.name, count: u.count as number | null })) },
              { title: "Departments", all: "/subjects", items: [...departments].sort((a, b) => b.count - a.count).slice(0, 5).map((d) => ({ href: `/notes?department=${d.slug}`, name: d.name, count: d.count as number | null })) },
              { title: "Categories", all: "/notes", items: categories.slice(0, 5).map((c) => ({ href: `/notes?category=${c.slug}`, name: c.name, count: null as number | null })) },
            ].map((col) => (
              <div key={col.title} className="card rounded-[2rem] p-4">
                <h3 className="px-3 py-2 text-lg font-semibold">{col.title}</h3>
                <ul>
                  {col.items.map((item) => (
                    <li key={item.href}>
                      <Link href={item.href} className="flex justify-between gap-3 rounded-full px-3 py-2 text-sm hover:bg-brand-soft">
                        <span className="truncate">{item.name}</span>
                        {item.count !== null && <span className="text-muted tabular-nums">{item.count}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link href={col.all} className="link block px-3 py-2 text-sm">View all</Link>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
