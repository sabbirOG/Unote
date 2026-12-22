import { and, desc, eq } from "drizzle-orm";
import { Search, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { NoteGrid } from "@/components/note-card";
import { NotebookGrid } from "@/components/notebook/grid";
import { EmptyState, PageHeader } from "@/components/ui";
import { db, schema } from "@/db";
import { selectCards, selectNotebooks } from "@/server/queries";

const { notes, universities } = schema;

const load = cache(async (slug: string) => {
  const [row] = await db.select().from(universities).where(eq(universities.slug, slug));
  return row ?? null;
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const university = await load(slug);
  return { title: university ? `${university.name} notes` : "University", alternates: { canonical: `/universities/${slug}` } };
}

export default async function UniversityPage({ params }: { params: Promise<{ slug: string }> }) {
  const university = await load((await params).slug);
  if (!university) notFound();
  const [list, notebooks] = await Promise.all([
    selectCards().where(and(eq(notes.universityId, university.id), eq(notes.status, "approved"))).orderBy(desc(notes.createdAt)).limit(24),
    selectNotebooks(university.id),
  ]);
  return (
    <div className="container-page pt-6">
      <PageHeader panel title={university.name} description={["Notes shared by its students", university.location].filter(Boolean).join(" · ")}
        actions={<>
          <Link href="/upload" className="btn btn-primary"><Upload className="size-4" />Share a note</Link>
          <Link href={`/notes?university=${university.slug}`} className="btn btn-secondary"><Search className="size-4" />Search these notes</Link>
        </>} />
      <h2 className="mt-10 mb-4 text-3xl font-semibold">Notes</h2>
      {list.length ? <NoteGrid notes={list} className="2xl:grid-cols-4" /> : <EmptyState title="No notes here yet">Be the first student to share one.</EmptyState>}
      {notebooks.length > 0 && <>
        <h2 className="mt-14 mb-4 text-3xl font-semibold">Notebooks</h2>
        <NotebookGrid notebooks={notebooks} />
      </>}
    </div>
  );
}
