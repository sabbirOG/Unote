import { and, desc, eq } from "drizzle-orm";
import { Bookmark } from "lucide-react";
import Link from "next/link";
import { NoteGrid } from "@/components/note-card";
import { EmptyState, PageHeader } from "@/components/ui";
import { schema } from "@/db";
import { requireUser } from "@/server/auth";
import { selectCards } from "@/server/queries";

const { notes, bookmarks } = schema;

export default async function Saved() {
  const user = await requireUser("/dashboard/saved");
  const list = await selectCards()
    .innerJoin(bookmarks, and(eq(bookmarks.noteId, notes.id), eq(bookmarks.userId, user.id)))
    .where(eq(notes.status, "approved"))
    .orderBy(desc(bookmarks.createdAt));
  return (
    <>
      <PageHeader title="Saved resources" />
      <div className="mt-6">
        {list.length ? <NoteGrid notes={list} className="lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" /> : (
          <EmptyState icon={<Bookmark className="size-5" />} title="Nothing saved yet" action={<Link href="/notes" className="btn btn-primary">Browse the library</Link>}>
            Press Save on any resource to keep it here.
          </EmptyState>
        )}
      </div>
    </>
  );
}
