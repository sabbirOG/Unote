import { and, eq, sql } from "drizzle-orm";
import type { MetadataRoute } from "next";
import { db, schema } from "@/db";
import { absolute } from "@/lib/seo";
import { courseSlugSql } from "@/server/seo";

export const dynamic = "force-dynamic";

const { notes, notebooks, subjects, universities } = schema;

/** Only pages with something to read. Empty subjects and universities join once they have notes. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const approved = eq(notes.status, "approved");
  const latest = sql<string>`max(${notes.updatedAt})`;
  const [noteList, bySubject, byCourse, byUniversity, books] = await Promise.all([
    db.select({ slug: notes.slug, at: notes.updatedAt }).from(notes).where(approved).orderBy(sql`${notes.createdAt} desc`).limit(40_000),
    db.select({ slug: subjects.slug, at: latest }).from(notes).innerJoin(subjects, eq(subjects.id, notes.subjectId)).where(approved).groupBy(subjects.slug),
    db.select({ slug: courseSlugSql, at: latest }).from(notes).where(and(approved, sql`${courseSlugSql} <> ''`)).groupBy(courseSlugSql),
    db.select({ id: universities.id, slug: universities.slug, at: latest }).from(notes).innerJoin(universities, eq(universities.id, notes.universityId)).where(approved).groupBy(universities.id),
    db.select({ id: notebooks.id, at: notebooks.updatedAt, university: universities.slug }).from(notebooks).leftJoin(universities, eq(universities.id, notebooks.universityId)).limit(4000),
  ]);
  const seen = new Set(byUniversity.map((u) => u.slug));
  const fromBooks = [...new Set(books.map((b) => b.university).filter((s): s is string => Boolean(s) && !seen.has(s!)))];
  const entry = (path: string, at?: string | Date) => ({ url: absolute(path), ...(at && { lastModified: new Date(at) }) });
  return [
    ...["", "/notes", "/subjects", "/universities", "/notebook", "/unote", "/about", "/guidelines"].map((p) => entry(p)),
    ...byUniversity.map((u) => entry(`/universities/${u.slug}`, u.at)),
    ...fromBooks.map((slug) => entry(`/universities/${slug}`)),
    ...bySubject.map((s) => entry(`/subjects/${s.slug}`, s.at)),
    ...byCourse.map((c) => entry(`/courses/${c.slug}`, c.at)),
    ...noteList.map((n) => entry(`/notes/${n.slug}`, n.at)),
    ...books.map((b) => entry(`/notebook/${b.id}`, b.at)),
  ];
}
