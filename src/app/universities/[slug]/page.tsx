import { and, desc, eq } from "drizzle-orm";
import { Search, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { NoteGrid } from "@/components/note-card";
import { Breadcrumbs, JsonLd, LinkChips } from "@/components/seo";
import { NotebookGrid } from "@/components/notebook/grid";
import { EmptyState, PageHeader } from "@/components/ui";
import { db, schema } from "@/db";
import { absolute, pageMeta } from "@/lib/seo";
import { plural } from "@/lib/utils";
import { selectCards, selectNotebooks } from "@/server/queries";
import { coverage } from "@/server/seo";

const { notes, universities } = schema;

const load = cache(async (slug: string) => {
  const [university] = await db.select().from(universities).where(eq(universities.slug, slug));
  if (!university) return null;
  const [covers, notebooks] = await Promise.all([coverage(eq(notes.universityId, university.id)), selectNotebooks(university.id)]);
  return { university, covers, notebooks };
});

function summary({ university: u, covers }: NonNullable<Awaited<ReturnType<typeof load>>>) {
  const name = u.shortName ? `${u.name} (${u.shortName})` : u.name;
  const place = u.location ? ` in ${u.location}` : "";
  if (!covers.total) return `Lecture notes and past papers from ${name}${place}, shared by its own students. Be the first to add one.`;
  return `${plural(covers.total, "free resource")} from students of ${name}${place}${covers.subjects.length ? `, covering ${covers.subjects.slice(0, 3).map((s) => s.name).join(", ")}` : ""}.`;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const data = await load(slug);
  if (!data) return { title: "University", robots: { index: false } };
  const { university: u, covers, notebooks } = data;
  return pageMeta({
    title: `${u.name}${u.shortName ? ` (${u.shortName})` : ""} notes and past papers`,
    description: summary(data),
    path: `/universities/${slug}`,
    index: covers.total + notebooks.length > 0,
    ownImage: true,
  });
}

export default async function UniversityPage({ params }: { params: Promise<{ slug: string }> }) {
  const data = await load((await params).slug);
  if (!data) notFound();
  const { university, covers, notebooks } = data;
  const list = await selectCards().where(and(eq(notes.universityId, university.id), eq(notes.status, "approved"))).orderBy(desc(notes.createdAt)).limit(24);
  return (
    <div className="container-page pt-6">
      <Breadcrumbs trail={[{ name: "Universities", href: "/universities" }, { name: university.name, href: `/universities/${university.slug}` }]} />
      <JsonLd data={{
        "@context": "https://schema.org", "@type": "CollectionPage", name: `${university.name} notes`, url: absolute(`/universities/${university.slug}`),
        about: { "@type": "CollegeOrUniversity", name: university.name, ...(university.shortName && { alternateName: university.shortName }), ...(university.location && { address: { "@type": "PostalAddress", addressLocality: university.location, addressCountry: "BD" } }) },
      }} />
      <PageHeader panel title={`${university.name} notes`} description={summary(data)}
        actions={<>
          <Link href="/upload" className="btn btn-primary"><Upload className="size-4" />Share a note</Link>
          <Link href={`/notes?university=${university.slug}`} className="btn btn-secondary"><Search className="size-4" />Search these notes</Link>
        </>} />
      <LinkChips title="Subjects" links={covers.subjects} />
      <LinkChips title="Courses" links={covers.courses} />
      <h2 className="mt-10 mb-4 text-3xl font-semibold">Newest notes</h2>
      {list.length ? <NoteGrid notes={list} className="2xl:grid-cols-4" /> : <EmptyState title="No notes here yet">Be the first student to share one.</EmptyState>}
      {notebooks.length > 0 && <>
        <h2 className="mt-14 mb-4 text-3xl font-semibold">Notebooks</h2>
        <NotebookGrid notebooks={notebooks} />
      </>}
    </div>
  );
}
