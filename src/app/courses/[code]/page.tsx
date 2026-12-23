import { and, desc, eq } from "drizzle-orm";
import { Search, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { NoteGrid } from "@/components/note-card";
import { Breadcrumbs, LinkChips } from "@/components/seo";
import { PageHeader } from "@/components/ui";
import { schema } from "@/db";
import { courseSlug, pageMeta } from "@/lib/seo";
import { plural } from "@/lib/utils";
import { selectCards } from "@/server/queries";
import { coverage, courseSlugSql } from "@/server/seo";

const { notes } = schema;
type Props = { params: Promise<{ code: string }> };

/** A course page exists only once someone has shared a note for it. */
const load = cache(async (slug: string) => {
  if (!slug) return null;
  const covers = await coverage(eq(courseSlugSql, slug));
  return covers.total ? { code: covers.courses[0].name, covers } : null;
});

const summary = (code: string, covers: Awaited<ReturnType<typeof coverage>>) =>
  `${plural(covers.total, "free resource")} for ${code}${covers.subjects[0] ? ` (${covers.subjects[0].name})` : ""}: lecture notes, summaries and past papers${covers.universities[0] ? ` from students of ${covers.universities.slice(0, 2).map((u) => u.name).join(" and ")}` : ""}.`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = courseSlug(decodeURIComponent((await params).code));
  const data = await load(slug);
  if (!data) return { title: "Course", robots: { index: false } };
  const subject = data.covers.subjects[0]?.name;
  return pageMeta({ title: `${data.code} notes${subject ? ` — ${subject}` : ""}`, description: summary(data.code, data.covers), path: `/courses/${slug}` });
}

export default async function CoursePage({ params }: Props) {
  const raw = (await params).code;
  const slug = courseSlug(decodeURIComponent(raw));
  if (slug && slug !== raw) permanentRedirect(`/courses/${slug}`);
  const data = await load(slug);
  if (!data) notFound();
  const { code, covers } = data;
  const list = await selectCards().where(and(eq(courseSlugSql, slug), eq(notes.status, "approved"))).orderBy(desc(notes.createdAt)).limit(24);
  const subject = covers.subjects[0];
  return (
    <div className="container-page pt-6">
      <Breadcrumbs trail={[{ name: "Subjects", href: "/subjects" }, ...(subject ? [{ name: subject.name, href: subject.href }] : []), { name: code, href: `/courses/${slug}` }]} />
      <PageHeader panel title={`${code} notes`} description={summary(code, covers)}
        actions={<>
          <Link href="/upload" className="btn btn-primary"><Upload className="size-4" />Share a note</Link>
          <Link href={`/notes?course=${encodeURIComponent(code)}`} className="btn btn-secondary"><Search className="size-4" />Search and filter</Link>
        </>} />
      <h2 className="mt-10 mb-4 text-3xl font-semibold">Newest {code} notes</h2>
      <NoteGrid notes={list} className="2xl:grid-cols-4" />
      <LinkChips title="Subject" links={covers.subjects} />
      <LinkChips title="Shared by students of" links={covers.universities} />
    </div>
  );
}
