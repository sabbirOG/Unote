import { desc, eq, sql } from "drizzle-orm";
import { Pencil, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { ConfirmAction } from "@/components/confirm";
import { EmptyState, PageHeader, Pagination, StatusBadge } from "@/components/ui";
import { db, schema } from "@/db";
import { formatDate, pageOf, plural } from "@/lib/utils";
import { deleteNote } from "@/server/actions/notes";
import { requireUser } from "@/server/auth";

const { notes } = schema;
const SIZE = 20;

export default async function MyUploads({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requireUser("/dashboard/uploads");
  const [{ n: total }] = await db.select({ n: sql<number>`count(*)::int` }).from(notes).where(eq(notes.ownerId, user.id));
  const { page, pages } = pageOf((await searchParams).page, total, SIZE);
  const list = await db.select().from(notes).where(eq(notes.ownerId, user.id)).orderBy(desc(notes.createdAt)).limit(SIZE).offset((page - 1) * SIZE);
  return (
    <>
      <PageHeader title="My uploads" actions={<Link href="/upload" className="btn btn-primary"><Upload className="size-4" />Upload</Link>} />
      <div className="mt-6">
        {!list.length ? <EmptyState title="You have not uploaded anything" action={<Link href="/upload" className="btn btn-primary">Share your first resource</Link>} /> : (
          <ul className="card divide-y divide-line">
            {list.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 flex-1 basis-60">
                  <Link href={`/notes/${n.slug}`} className="font-semibold hover:text-brand">{n.title}</Link>
                  <p className="text-sm text-muted">{formatDate(n.createdAt)} · {plural(n.downloadCount, "download")} · {plural(n.likeCount, "upvote")}</p>
                  {n.status === "rejected" && <p className="mt-1 text-sm text-danger">Reason: {n.rejectionReason}</p>}
                </div>
                <StatusBadge status={n.status} />
                <Link href={`/notes/${n.slug}/edit`} className="btn btn-secondary btn-sm" aria-label={`Edit ${n.title}`}><Pencil className="size-4" /></Link>
                <ConfirmAction action={deleteNote} fields={{ id: n.id }} trigger={<Trash2 className="size-4" />} triggerLabel={`Delete ${n.title}`}
                  title="Delete this resource?" description="The file, its reviews and comments are removed permanently." confirmLabel="Delete permanently" />
              </li>
            ))}
          </ul>
        )}
        <Pagination page={page} pages={pages} href={(p) => `/dashboard/uploads?page=${p}`} />
      </div>
    </>
  );
}
