import { and, desc, eq, sql } from "drizzle-orm";
import { Bookmark } from "lucide-react";
import Link from "next/link";
import { NoteGrid } from "@/components/note-card";
import { EmptyState, PageHeader, Pagination } from "@/components/ui";
import { db, schema } from "@/db";
import { pageOf } from "@/lib/utils";
import { requireUser } from "@/server/auth";
import { selectCards } from "@/server/queries";

const { notes, bookmarks } = schema;
const SIZE = 24;

export default async function Saved({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requireUser("/dashboard/saved");
  const mine = and(eq(bookmarks.noteId, notes.id), eq(bookmarks.userId, user.id));
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(notes).innerJoin(bookmarks, mine).where(eq(notes.status, "approved"));
  const { page, pages } = pageOf((await searchParams).page, n, SIZE);
  const list = await selectCards()
    .innerJoin(bookmarks, mine)
    .where(eq(notes.status, "approved"))
    .orderBy(desc(bookmarks.createdAt)).limit(SIZE).offset((page - 1) * SIZE);
  return (
    <>
      <PageHeader title="Saved resources" />
      <div className="mt-6">
        {list.length ? <NoteGrid notes={list} className="lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" /> : (
          <EmptyState icon={<Bookmark className="size-5" />} title="Nothing saved yet" action={<Link href="/notes" className="btn btn-primary">Browse the library</Link>}>
            Press Save on any resource to keep it here.
          </EmptyState>
        )}
        <Pagination page={page} pages={pages} href={(p) => `/dashboard/saved?page=${p}`} />
      </div>
    </>
  );
}
