import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { after } from "next/server";
import { db, schema } from "@/db";
import { absolute, courseSlug } from "@/lib/seo";

const { notes, subjects, universities } = schema;
const count = sql<number>`count(*)::int`;
/** Course codes as they appear in addresses: "CSE 2215" → "cse-2215". Mirrors courseSlug. */
export const courseSlugSql = sql<string>`trim(both '-' from regexp_replace(lower(${notes.courseCode}), '[^a-z0-9]+', '-', 'g'))`;

/** What a group of approved notes covers, for the links and text on subject, course and university pages. */
export async function coverage(where: SQL) {
  const scope = and(where, eq(notes.status, "approved"));
  const [[total], bySubject, byCourse, byUniversity] = await Promise.all([
    db.select({ n: count, updated: sql<string | null>`max(${notes.updatedAt})` }).from(notes).where(scope),
    db.select({ name: subjects.name, slug: subjects.slug, n: count }).from(notes).innerJoin(subjects, eq(subjects.id, notes.subjectId)).where(scope).groupBy(subjects.id).orderBy(desc(count)).limit(20),
    db.select({ code: sql<string>`min(${notes.courseCode})`, slug: courseSlugSql, n: count }).from(notes).where(and(scope, sql`${courseSlugSql} <> ''`)).groupBy(courseSlugSql).orderBy(desc(count)).limit(20),
    db.select({ name: universities.name, slug: universities.slug, n: count }).from(notes).innerJoin(universities, eq(universities.id, notes.universityId)).where(scope).groupBy(universities.id).orderBy(desc(count)).limit(20),
  ]);
  return {
    total: total.n,
    subjects: bySubject.map((s) => ({ href: `/subjects/${s.slug}`, name: s.name, count: s.n })),
    courses: byCourse.map((c) => ({ href: `/courses/${c.slug}`, name: c.code, count: c.n })),
    universities: byUniversity.map((u) => ({ href: `/universities/${u.slug}`, name: u.name, count: u.n })),
  };
}

/** Tells Bing and other IndexNow search engines about a new page. Free, and off until INDEXNOW_KEY is set. */
export function announce(note: { slug: string; courseCode: string }) {
  const key = process.env.INDEXNOW_KEY;
  if (!key || process.env.VERCEL_ENV !== "production") return;
  const course = courseSlug(note.courseCode);
  after(() => fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: new URL(absolute("/")).host, key, keyLocation: absolute("/indexnow.txt"), urlList: [absolute(`/notes/${note.slug}`), ...(course ? [absolute(`/courses/${course}`)] : [])] }),
    signal: AbortSignal.timeout(5000),
  }).then(() => undefined, (error) => console.warn("IndexNow did not answer", error)));
}
