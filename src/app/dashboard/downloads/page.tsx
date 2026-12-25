import { and, desc, eq, sql } from "drizzle-orm";
import { Download } from "lucide-react";
import Link from "next/link";
import { EmptyState, PageHeader, Pagination } from "@/components/ui";
import { db, schema } from "@/db";
import { formatDate, pageOf } from "@/lib/utils";
import { requireUser } from "@/server/auth";

const { notes, downloads } = schema;
const SIZE = 20;

export default async function History({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requireUser("/dashboard/downloads");
  const shown = and(eq(notes.id, downloads.noteId), eq(notes.status, "approved"));
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(downloads).innerJoin(notes, shown).where(eq(downloads.userId, user.id));
  const { page, pages } = pageOf((await searchParams).page, n, SIZE);
  const list = await db
    .select({ id: downloads.id, at: downloads.createdAt, noteId: notes.id, title: notes.title, slug: notes.slug, ext: notes.fileExt })
    .from(downloads)
    .innerJoin(notes, shown)
    .where(eq(downloads.userId, user.id))
    .orderBy(desc(downloads.createdAt))
    .limit(SIZE).offset((page - 1) * SIZE);
  return (
    <>
      <PageHeader title="Download history" />
      <div className="mt-6">
        {!list.length ? <EmptyState icon={<Download className="size-5" />} title="No downloads yet" action={<Link href="/notes" className="btn btn-primary">Find something to read</Link>} /> : (
          <ul className="card divide-y divide-line">
            {list.map((d) => (
              <li key={d.id} className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <Link href={`/notes/${d.slug}`} className="font-semibold hover:text-brand">{d.title}</Link>
                  <p className="text-sm text-muted">{formatDate(d.at)} · {d.ext.toUpperCase()}</p>
                </div>
                <a href={`/api/notes/${d.noteId}/file?download=1`} download className="btn btn-secondary btn-sm" aria-label={`Download ${d.title} again`}><Download className="size-4" /></a>
              </li>
            ))}
          </ul>
        )}
        <Pagination page={page} pages={pages} href={(p) => `/dashboard/downloads?page=${p}`} />
      </div>
    </>
  );
}
