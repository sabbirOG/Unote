import { and, desc, eq } from "drizzle-orm";
import { Download } from "lucide-react";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/ui";
import { db, schema } from "@/db";
import { formatDate } from "@/lib/utils";
import { requireUser } from "@/server/auth";

const { notes, downloads } = schema;

export default async function History() {
  const user = await requireUser("/dashboard/downloads");
  const list = await db
    .select({ id: downloads.id, at: downloads.createdAt, noteId: notes.id, title: notes.title, slug: notes.slug, ext: notes.fileExt })
    .from(downloads)
    .innerJoin(notes, and(eq(notes.id, downloads.noteId), eq(notes.status, "approved")))
    .where(eq(downloads.userId, user.id))
    .orderBy(desc(downloads.createdAt))
    .limit(100);
  return (
    <>
      <PageHeader title="Download history" description="Your last 100 downloads." />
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
      </div>
    </>
  );
}
