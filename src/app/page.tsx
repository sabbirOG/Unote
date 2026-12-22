import { and, desc, eq } from "drizzle-orm";
import { ArrowRight, BadgeCheck, BookOpen, FileSearch, NotebookPen, Search, Upload } from "lucide-react";
import Link from "next/link";
import { NoteGrid, spineColor } from "@/components/note-card";
import { db, schema } from "@/db";
import { formatCount, plural } from "@/lib/utils";
import { departmentCounts, platformStats, selectCards, subjectCounts, universityCounts } from "@/server/queries";
import { getTaxonomy } from "@/server/queries";

const { notes } = schema;

function SectionTitle({ eyebrow, title, href, link }: { eyebrow: string; title: string; href?: string; link?: string }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-4">
      <div>
        <p className="eyebrow mb-1">{eyebrow}</p>
        <h2 className="text-2xl font-semibold sm:text-3xl">{title}</h2>
      </div>
      {href && <Link href={href} className="link flex shrink-0 items-center gap-1 text-sm">{link}<ArrowRight className="size-4" /></Link>}
    </div>
  );
}

export default async function HomePage() {
  const approved = eq(notes.status, "approved");
  const [stats, featured, recent, subjects, universities, departments, { categories }] = await Promise.all([
    platformStats(),
    selectCards().where(and(approved, eq(notes.featured, true))).orderBy(desc(notes.createdAt)).limit(3),
    selectCards().where(approved).orderBy(desc(notes.createdAt)).limit(6),
    subjectCounts(),
    universityCounts(),
    departmentCounts(),
    getTaxonomy(),
  ]);
  const popular = subjects.filter((s) => s.count > 0).slice(0, 8);
  const preview = (featured.length ? featured : recent).slice(0, 3);

  return (
    <>
      <section className="ruled border-b border-line">
        <div className="container-page py-14 lg:py-20">
          <div className="rise mx-auto max-w-3xl text-center">
            <p className="eyebrow">The student notes library</p>
            <h1 className="mt-4 text-4xl leading-[1.08] font-semibold text-balance sm:text-6xl">Good notes deserve a <span className="marker">second reader</span>.</h1>
            <p className="mx-auto mt-5 max-w-xl text-lg text-balance text-muted">Find lecture notes, past papers and summaries for your course.</p>
            <form action="/notes" role="search" className="mx-auto mt-8 flex max-w-2xl items-center gap-2 rounded-2xl border border-line bg-surface p-2 shadow-sm focus-within:border-brand">
              <Search className="ml-2 size-5 shrink-0 text-muted" aria-hidden />
              <input type="search" name="q" className="min-w-0 flex-1 bg-transparent py-2 outline-none placeholder:text-muted/70" placeholder="Course code, subject or topic" aria-label="Search academic resources" maxLength={100} />
              <button className="btn btn-primary h-11 px-6">Search</button>
            </form>
            {popular.length > 0 && (
              <p className="mt-4 flex flex-wrap items-center justify-center gap-2 text-sm text-muted">
                Popular:
                {popular.slice(0, 4).map((s) => <Link key={s.slug} href={`/notes?subject=${s.slug}`} className="chip border border-line bg-surface py-1 hover:text-brand">{s.name}</Link>)}
              </p>
            )}
            <div className="mt-8 flex flex-wrap justify-center gap-2">
              <Link href="/upload" className="btn btn-dark"><Upload className="size-4" />Upload your notes</Link>
              <Link href="/notes" className="btn btn-secondary"><BookOpen className="size-4" />Browse the library</Link>
            </div>
          </div>

          {preview.length > 0 && (
            <ul className="mx-auto mt-14 hidden max-w-5xl gap-4 md:grid md:grid-cols-3" aria-label="Highlighted resources">
              {preview.map((n, i) => (
                <li key={n.id} className="rise" style={{ animationDelay: `${i * 90}ms` }}>
                  <Link href={`/notes/${n.slug}`} className="card relative block h-full overflow-hidden p-5 pt-6 shadow-sm transition-transform hover:-translate-y-1">
                    <span className="absolute inset-x-0 top-0 h-1.5" style={{ background: spineColor(n.subject ?? n.title) }} />
                    <span className="block text-[0.6875rem] font-bold tracking-widest text-muted uppercase">{n.courseCode || n.subject}</span>
                    <span className="mt-1.5 block font-display font-semibold">{n.title}</span>
                    <span className="mt-2 block text-xs text-muted">{n.author} · {n.fileExt.toUpperCase()}{n.pageCount ? ` · ${plural(n.pageCount, "page")}` : ""}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section aria-label="Platform statistics" className="border-b border-line bg-ink text-white">
        <dl className="container-page grid grid-cols-2 gap-6 py-8 md:grid-cols-4">
          {([["Resources", stats.resources], ["Downloads", stats.downloads], ["Members", stats.members], ["Universities", stats.universities]] as const).map(([label, value]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="text-sm text-white/60">{label}</dt>
              <dd className="font-display text-3xl font-semibold">{formatCount(value)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="container-page space-y-16 pt-14">
        {featured.length > 0 && (
          <section>
            <SectionTitle eyebrow="Picked by moderators" title="Featured notes" href="/notes?sort=popular" link="Most popular" />
            <NoteGrid notes={featured} />
          </section>
        )}

        <section>
          <SectionTitle eyebrow="Fresh" title="Recently uploaded" href="/notes" link="See all" />
          {recent.length ? <NoteGrid notes={recent} /> : (
            <p className="card ruled p-10 text-center text-muted">No resources yet. <Link href="/upload" className="link">Upload the first one</Link>.</p>
          )}
        </section>

        {popular.length > 0 && (
          <section>
            <SectionTitle eyebrow="Subjects" title="Popular subjects" href="/subjects" link="All subjects" />
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {popular.map((s) => (
                <li key={s.slug}>
                  <Link href={`/notes?subject=${s.slug}`} className="card flex h-full flex-col p-4 transition-colors hover:border-brand/40">
                    <span className="mb-3 h-1 w-8 rounded" style={{ background: spineColor(s.name) }} />
                    <span className="font-semibold">{s.name}</span>
                    <span className="text-sm text-muted">{s.count} resource{s.count !== 1 && "s"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <SectionTitle eyebrow="Navigate" title="Start from where you study" />
          <div className="grid gap-4 md:grid-cols-3">
            {[
              { title: "Universities", all: "/universities", items: universities.slice(0, 5).map((u) => ({ href: `/notes?university=${u.slug}`, name: u.name, count: u.count as number | null })) },
              { title: "Departments", all: "/subjects", items: departments.slice(0, 5).map((d) => ({ href: `/notes?department=${d.slug}`, name: d.name, count: d.count as number | null })) },
              { title: "Categories", all: "/notes", items: categories.slice(0, 5).map((c) => ({ href: `/notes?category=${c.slug}`, name: c.name, count: null as number | null })) },
            ].map((col) => (
              <div key={col.title} className="card p-2">
                <h3 className="px-3 py-2 text-lg font-semibold">{col.title}</h3>
                <ul>
                  {col.items.map((item) => (
                    <li key={item.href}>
                      <Link href={item.href} className="flex justify-between gap-3 rounded-lg px-3 py-2 text-sm hover:bg-sunken">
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

        <section className="grid gap-4 md:grid-cols-3">
          {[
            { icon: FileSearch, title: "Preview first", text: "Read PDFs and text files in the browser before you download." },
            { icon: BadgeCheck, title: "Reviewed before publishing", text: "Moderators check uploads, and readers can rate and report." },
            { icon: NotebookPen, title: "Unote", text: "Type on one device, read it on another. No account needed.", href: "/unote" },
          ].map(({ icon: Icon, title, text, href }) => (
            <div key={title} className="card relative p-6">
              <Icon className="size-6 text-brand" aria-hidden />
              <h3 className="mt-3 text-lg font-semibold">{href ? <Link href={href} className="after:absolute after:inset-0 hover:text-brand">{title}</Link> : title}</h3>
              <p className="mt-1 text-sm text-muted">{text}</p>
            </div>
          ))}
        </section>

        <section className="ruled flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-line bg-surface p-8 sm:p-12">
          <div>
            <h2 className="text-2xl font-semibold sm:text-3xl">Your notes could be someone&apos;s turning point.</h2>
            <p className="mt-2 text-muted">Upload a PDF or document and build a public contribution profile.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/upload" className="btn btn-primary">Share a resource</Link>
            <Link href="/guidelines" className="btn btn-secondary">Guidelines</Link>
          </div>
        </section>
      </div>
    </>
  );
}
