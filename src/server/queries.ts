import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { cache } from "react";
import { db, schema } from "@/db";
import { PAGE_SIZE, type Sort } from "@/lib/constants";
import type { NotebookPage } from "@/lib/notebook";
import { param } from "@/lib/utils";

const { universityDepartments, notebooks, notes, profiles, subjects, departments, universities, categories, courses, users } = schema;

type CardPerson = { name: string; username: string | null };
/** The people credited, members under their current name and username. Suspended ones have no page, so no username. */
const credited = sql<CardPerson[]>`(select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(m.display_name, p.item->>'name'), 'username', case when a.id is not null then m.username end) order by p.place), '[]'::jsonb)
  from jsonb_array_elements(${notes.people}) with ordinality as p(item, place) left join ${profiles} m on m.user_id = (p.item->>'userId')::uuid left join ${users} a on a.id = m.user_id and a.status = 'active')`
  .mapWith((value: unknown) => (typeof value === "string" ? JSON.parse(value) : value) as CardPerson[]);

export const cardColumns = {
  id: notes.id,
  slug: notes.slug,
  title: notes.title,
  description: notes.description,
  courseCode: notes.courseCode,
  fileExt: notes.fileExt,
  fileSize: notes.fileSize,
  pageCount: notes.pageCount,
  semester: notes.semester,
  status: notes.status,
  rejectionReason: notes.rejectionReason,
  featured: notes.featured,
  downloadCount: notes.downloadCount,
  likeCount: notes.likeCount,
  ratingSum: notes.ratingSum,
  ratingCount: notes.ratingCount,
  createdAt: notes.createdAt,
  subject: subjects.name,
  university: universities.shortName,
  category: categories.name,
  author: profiles.displayName,
  username: profiles.username,
  people: credited.as("credited"),
};

export function selectCards() {
  return db
    .select(cardColumns)
    .from(notes)
    .innerJoin(profiles, eq(profiles.userId, notes.ownerId))
    .leftJoin(subjects, eq(subjects.id, notes.subjectId))
    .leftJoin(universities, eq(universities.id, notes.universityId))
    .leftJoin(categories, eq(categories.id, notes.categoryId));
}
export type NoteCardData = Awaited<ReturnType<typeof selectCards>>[number];

export type NoteFilters = {
  q?: string;
  university?: string;
  department?: string;
  subject?: string;
  course?: string;
  category?: string;
  semester?: string;
  type?: string;
  sort?: string;
  page?: string;
};

const popularity = sql`(${notes.downloadCount} + ${notes.likeCount} * 3 + ${notes.viewCount} * 0.1)`;

export async function searchNotes(filters: NoteFilters) {
  const f: NoteFilters = Object.fromEntries(Object.entries(filters).map(([k, v]) => [k, param(v)]));
  const where: SQL[] = [eq(notes.status, "approved")];
  const q = f.q?.trim().slice(0, 100);
  const like = q ? `%${q.replace(/[\\%_]/g, "\\$&")}%` : "";
  const tsq = q ? sql`websearch_to_tsquery('english', ${q})` : null;

  if (q && tsq) {
    where.push(
      or(
        sql`${notes.search} @@ ${tsq}`,
        ilike(notes.title, like),
        ilike(notes.courseCode, like),
        ilike(notes.keywords, like),
        ilike(subjects.name, like),
        ilike(universities.name, like),
        ilike(universities.shortName, like),
      )!,
    );
  }
  if (f.university) where.push(eq(universities.slug, f.university));
  if (f.subject) where.push(eq(subjects.slug, f.subject));
  if (f.category) where.push(eq(categories.slug, f.category));
  if (f.department) {
    where.push(sql`${notes.departmentId} in (select id from ${departments} where ${departments.slug} = ${f.department})`);
  }
  if (f.course) where.push(ilike(notes.courseCode, f.course.replace(/[\\%_]/g, "\\$&")));
  const semester = Number(f.semester);
  if (Number.isInteger(semester) && semester >= 1 && semester <= 12) where.push(eq(notes.semester, semester));
  if (f.type) where.push(eq(notes.fileExt, f.type));

  const sort: Sort = f.sort === "popular" || f.sort === "rating" || f.sort === "newest" || f.sort === "relevance"
    ? f.sort
    : q ? "relevance" : "newest";
  const newest = desc(notes.createdAt);
  const order =
    sort === "popular" ? [desc(popularity), newest]
    : sort === "rating" ? [sql`(${notes.ratingSum}::float / nullif(${notes.ratingCount}, 0)) desc nulls last`, desc(notes.ratingCount), newest]
    : sort === "relevance" && tsq ? [sql`ts_rank(${notes.search}, ${tsq}) + (case when ${notes.title} ilike ${like} then 1 else 0 end) desc`, desc(popularity)]
    : [newest];

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(notes)
    .leftJoin(subjects, eq(subjects.id, notes.subjectId))
    .leftJoin(universities, eq(universities.id, notes.universityId))
    .leftJoin(categories, eq(categories.id, notes.categoryId))
    .where(and(...where));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(Number(f.page)) || 1), pages);
  const items = await selectCards()
    .where(and(...where))
    .orderBy(...order)
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  return { items, total, page, pages, sort };
}

export const getTaxonomy = cache(async () => {
  const [u, d, s, c, k, l] = await Promise.all([
    db.select().from(universities).orderBy(asc(universities.name)),
    db.select().from(departments).orderBy(asc(departments.name)),
    db.select().from(subjects).orderBy(asc(subjects.name)),
    db.select().from(courses).orderBy(asc(courses.code)),
    db.select().from(categories).orderBy(asc(categories.name)),
    db.select().from(universityDepartments),
  ]);
  return { universities: u, departments: d, subjects: s, courses: c, categories: k, universityDepartments: l };
});
export type Taxonomy = Awaited<ReturnType<typeof getTaxonomy>>;

const approvedCount = sql<number>`count(${notes.id})::int`;
const approvedJoin = (column: AnyPgColumn, id: AnyPgColumn) => and(eq(column, id), eq(notes.status, "approved"));

export const subjectCounts = () =>
  db.select({ name: subjects.name, slug: subjects.slug, departmentId: subjects.departmentId, count: approvedCount })
    .from(subjects)
    .leftJoin(notes, approvedJoin(notes.subjectId, subjects.id))
    .groupBy(subjects.id)
    .orderBy(desc(approvedCount), asc(subjects.name));

/** For cards, which draw the first page and count the rest: a whole notebook can be megabytes, so the others come back empty. */
export const selectNotebooks = async (universityId?: number) =>
  (await db.select({ id: notebooks.id, title: notebooks.title, first: sql<NotebookPage>`${notebooks.pages}->0`, count: sql<number>`jsonb_array_length(${notebooks.pages})`, author: profiles.displayName, university: universities.shortName })
    .from(notebooks)
    .innerJoin(profiles, eq(profiles.userId, notebooks.ownerId))
    .leftJoin(universities, eq(universities.id, notebooks.universityId))
    .where(universityId ? eq(notebooks.universityId, universityId) : undefined)
    .orderBy(desc(notebooks.updatedAt))
    .limit(24)).map(({ first, count, ...book }) => ({ ...book, pages: Array.from({ length: count }, (_, i): NotebookPage => (i ? [] : first)) }));
export type NotebookCardData = Awaited<ReturnType<typeof selectNotebooks>>[number];

export const universityCounts = () =>
  db.select({ id: universities.id, name: universities.name, shortName: universities.shortName, slug: universities.slug, location: universities.location, count: approvedCount })
    .from(universities)
    .leftJoin(notes, approvedJoin(notes.universityId, universities.id))
    .groupBy(universities.id)
    .orderBy(desc(approvedCount), asc(universities.name));

export const departmentCounts = () =>
  db.select({ id: departments.id, name: departments.name, slug: departments.slug, count: approvedCount })
    .from(departments)
    .leftJoin(notes, approvedJoin(notes.departmentId, departments.id))
    .groupBy(departments.id)
    .orderBy(asc(departments.name));

export async function platformStats() {
  const [row] = await db
    .select({
      resources: sql<number>`count(*)::int`,
      downloads: sql<number>`coalesce(sum(${notes.downloadCount}), 0)::int`,
    })
    .from(notes)
    .where(eq(notes.status, "approved"));
  const [{ members }] = await db.select({ members: sql<number>`count(*)::int` }).from(users).where(eq(users.status, "active"));
  const [{ unis }] = await db.select({ unis: sql<number>`count(*)::int` }).from(universities);
  return { ...row, members, universities: unis };
}

export const getNoteBySlug = cache(async (slug: string) => {
  const [row] = await db
    .select({
      note: notes,
      author: profiles,
      subject: subjects,
      department: departments,
      university: universities,
      category: categories,
      course: courses,
    })
    .from(notes)
    .innerJoin(profiles, eq(profiles.userId, notes.ownerId))
    .leftJoin(subjects, eq(subjects.id, notes.subjectId))
    .leftJoin(departments, eq(departments.id, notes.departmentId))
    .leftJoin(universities, eq(universities.id, notes.universityId))
    .leftJoin(categories, eq(categories.id, notes.categoryId))
    .leftJoin(courses, eq(courses.id, notes.courseId))
    .where(eq(notes.slug, slug));
  return row ?? null;
});

export const canView = (
  note: { status: string; ownerId: string },
  user: { id: string; role: string } | null,
) => note.status === "approved" || user?.id === note.ownerId || user?.role === "admin";
