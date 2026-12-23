import { and, desc, eq } from "drizzle-orm";
import { Search, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { NoteGrid } from "@/components/note-card";
import { Breadcrumbs, LinkChips } from "@/components/seo";
import { EmptyState, PageHeader } from "@/components/ui";
import { db, schema } from "@/db";
import { pageMeta } from "@/lib/seo";
import { plural } from "@/lib/utils";
import { selectCards } from "@/server/queries";
import { coverage } from "@/server/seo";

const { notes, subjects } = schema;
type Props = { params: Promise<{ slug: string }> };

const load = cache(async (slug: string) => {
  const [subject] = await db.select().from(subjects).where(eq(subjects.slug, slug));
  return subject ? { subject, covers: await coverage(eq(notes.subjectId, subject.id)) } : null;
});

const summary = (name: string, total: number, courses: string[]) =>
  total
    ? `${plural(total, "free resource")} for ${name}${courses.length ? `, covering ${courses.slice(0, 4).join(", ")}` : ""}. Lecture notes, summaries and past papers shared by university students.`
    : `Lecture notes, summaries and past papers for ${name}, shared by university students.`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const data = await load(slug);
  if (!data) return { title: "Subject", robots: { index: false } };
  const { subject, covers } = data;
  return pageMeta({
    title: `${subject.name} notes, summaries and past papers`,
    description: summary(subject.name, covers.total, covers.courses.map((c) => c.name)),
    path: `/subjects/${slug}`,
    index: covers.total > 0,
  });
}

export default async function SubjectPage({ params }: Props) {
  const data = await load((await params).slug);
  if (!data) notFound();
  const { subject, covers } = data;
  const list = await selectCards().where(and(eq(notes.subjectId, subject.id), eq(notes.status, "approved"))).orderBy(desc(notes.createdAt)).limit(24);
  return (
    <div className="container-page pt-6">
      <Breadcrumbs trail={[{ name: "Subjects", href: "/subjects" }, { name: subject.name, href: `/subjects/${subject.slug}` }]} />
      <PageHeader panel title={`${subject.name} notes`} description={summary(subject.name, covers.total, covers.courses.map((c) => c.name))}
        actions={<>
          <Link href="/upload" className="btn btn-primary"><Upload className="size-4" />Share a note</Link>
          <Link href={`/notes?subject=${subject.slug}`} className="btn btn-secondary"><Search className="size-4" />Search and filter</Link>
        </>} />
      <LinkChips title="Courses" links={covers.courses} />
      <h2 className="mt-10 mb-4 text-3xl font-semibold">Newest {subject.name} notes</h2>
      {list.length ? <NoteGrid notes={list} className="2xl:grid-cols-4" /> : <EmptyState title="No notes here yet">Be the first student to share one.</EmptyState>}
      <LinkChips title="Shared by students of" links={covers.universities} />
    </div>
  );
}
