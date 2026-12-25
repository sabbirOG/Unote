import { and, desc, eq, or, sql } from "drizzle-orm";
import { Upload } from "lucide-react";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/ui";
import { db, schema } from "@/db";
import { formatCount, formatDate } from "@/lib/utils";
import { requireUser } from "@/server/auth";

const { notes, downloads, bookmarks, reviews, comments } = schema;

export default async function Overview() {
  const user = await requireUser("/dashboard");
  // Notes under review again are open only to their uploader.
  const shown = eq(notes.status, "approved");
  const open = or(shown, eq(notes.ownerId, user.id));
  const [[mine], [saved], [got], activity] = await Promise.all([
    db.select({
      total: sql<number>`count(*)::int`,
      pending: sql<number>`(count(*) filter (where ${notes.status} = 'pending'))::int`,
      downloads: sql<number>`coalesce(sum(${notes.downloadCount}),0)::int`,
      likes: sql<number>`coalesce(sum(${notes.likeCount}),0)::int`,
    }).from(notes).where(eq(notes.ownerId, user.id)),
    db.select({ n: sql<number>`count(*)::int` }).from(bookmarks).innerJoin(notes, eq(notes.id, bookmarks.noteId)).where(and(eq(bookmarks.userId, user.id), shown)),
    db.select({ n: sql<number>`count(*)::int` }).from(downloads).innerJoin(notes, eq(notes.id, downloads.noteId)).where(and(eq(downloads.userId, user.id), shown)),
    Promise.all([
      db.select({ at: notes.createdAt, title: notes.title, slug: notes.slug }).from(notes).where(eq(notes.ownerId, user.id)).orderBy(desc(notes.createdAt)).limit(8),
      db.select({ at: downloads.createdAt, title: notes.title, slug: notes.slug }).from(downloads).innerJoin(notes, eq(notes.id, downloads.noteId)).where(and(eq(downloads.userId, user.id), open)).orderBy(desc(downloads.createdAt)).limit(8),
      db.select({ at: reviews.createdAt, title: notes.title, slug: notes.slug }).from(reviews).innerJoin(notes, eq(notes.id, reviews.noteId)).where(and(eq(reviews.userId, user.id), open)).orderBy(desc(reviews.createdAt)).limit(8),
      db.select({ at: comments.createdAt, title: notes.title, slug: notes.slug }).from(comments).innerJoin(notes, eq(notes.id, comments.noteId)).where(and(eq(comments.userId, user.id), open)).orderBy(desc(comments.createdAt)).limit(8),
    ]).then(([u, d, r, c]) => [
      ...u.map((x) => ({ ...x, verb: "Uploaded" })), ...d.map((x) => ({ ...x, verb: "Downloaded" })),
      ...r.map((x) => ({ ...x, verb: "Reviewed" })), ...c.map((x) => ({ ...x, verb: "Commented on" })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 8)),
  ]);

  const tiles = [
    ["My uploads", mine.total, "/dashboard/uploads"],
    ["Awaiting review", mine.pending, "/dashboard/uploads"],
    ["Downloads of my work", mine.downloads, null],
    ["Upvotes", mine.likes, null],
    ["Saved", saved.n, "/dashboard/saved"],
    ["My downloads", got.n, "/dashboard/downloads"],
  ] as const;

  return (
    <>
      <PageHeader title={`Hello, ${user.username}`} description={`${user.email} · member since ${formatDate(user.createdAt)}`}
        actions={<Link href="/upload" className="btn btn-primary"><Upload className="size-4" />Upload</Link>} />
      <ul className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3">
        {tiles.map(([label, value, href]) => {
          const body = <><span className="block font-display text-3xl font-semibold">{formatCount(value)}</span><span className="text-sm text-muted">{label}</span></>;
          return <li key={label}>{href ? <Link href={href} className="card block h-full p-4 hover:border-brand/40">{body}</Link> : <div className="card h-full p-4">{body}</div>}</li>;
        })}
      </ul>
      <h2 className="mt-8 mb-3 text-xl font-semibold">Recent activity</h2>
      {activity.length ? (
        <ul className="card divide-y divide-line">
          {activity.map((a, i) => (
            <li key={i} className="flex justify-between gap-4 px-4 py-3 text-sm">
              <span className="min-w-0 truncate"><span className="text-muted">{a.verb}</span> <Link href={`/notes/${a.slug}`} className="font-medium hover:text-brand">{a.title}</Link></span>
              <span className="shrink-0 text-muted">{formatDate(a.at)}</span>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="Nothing yet" action={<Link href="/notes" className="btn btn-secondary">Browse the library</Link>}>Your uploads, downloads and reviews will show up here.</EmptyState>}
    </>
  );
}
