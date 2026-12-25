import { and, desc, eq, ilike, sql } from "drizzle-orm";
import { Check, Star, Trash2, X } from "lucide-react";
import Link from "next/link";
import { PreviewThumb } from "@/components/preview-thumb";
import { AdminSearch } from "@/components/admin-search";
import { ConfirmAction } from "@/components/confirm";
import { Dialog } from "@/components/dialog";
import { ActionForm, Field, Submit } from "@/components/form";
import { EmptyState, PageHeader, Pagination, StatusBadge } from "@/components/ui";
import { db, schema } from "@/db";
import { formatBytes, formatDate, param } from "@/lib/utils";
import { moderateNote } from "@/server/actions/admin";
import { requireAdmin } from "@/server/auth";

const { notes, profiles } = schema;
const TABS = ["pending", "approved", "rejected", "all"] as const;
const SIZE = 20;

export default async function AdminResources({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; page?: string }> }) {
  await requireAdmin();
  const params = await searchParams;
  const status = TABS.find((t) => t === params.status) ?? "pending";
  const q = param(params.q);
  const where = and(
    status === "all" ? undefined : eq(notes.status, status),
    q ? ilike(notes.title, `%${q.replace(/[\\%_]/g, "\\$&")}%`) : undefined,
  );
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(notes).where(where);
  const pages = Math.max(1, Math.ceil(n / SIZE));
  const page = Math.min(Math.max(1, Number(params.page) || 1), pages);
  const list = await db.select({ note: notes, author: profiles.displayName }).from(notes)
    .innerJoin(profiles, eq(profiles.userId, notes.ownerId)).where(where)
    .orderBy(desc(notes.createdAt)).limit(SIZE).offset((page - 1) * SIZE);
  const href = (p: number) => `/admin/resources?${new URLSearchParams({ status, ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <>
      <PageHeader title="Resources" />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-1" aria-label="Filter by status">
          {TABS.map((t) => <Link key={t} href={`/admin/resources?status=${t}`} className={`btn btn-sm capitalize ${t === status ? "btn-dark" : "btn-secondary"}`}>{t}</Link>)}
        </nav>
        <AdminSearch action="/admin/resources" q={q} hidden={{ status }} placeholder="Search by title" />
      </div>
      <div className="mt-4">
        {!list.length ? <EmptyState title={status === "pending" ? "The review queue is clear" : "No resources found"} /> : (
          <ul className="card divide-y divide-line">
            {list.map(({ note, author }) => (
              <li key={note.id} className="space-y-2 p-4">
                <div className="flex flex-wrap items-start gap-3">
                  {note.status === "pending" && note.fileExt === "pdf" && <PreviewThumb noteId={note.id} />}
                  <div className="min-w-0 flex-1 basis-64">
                    <Link href={`/notes/${note.slug}`} className="font-semibold hover:text-brand">{note.title}</Link>
                    <p className="text-sm text-muted">{author} · {formatDate(note.createdAt)} · {note.fileExt.toUpperCase()} {formatBytes(note.fileSize)}</p>
                    <p className="mt-1 line-clamp-2 text-sm">{note.description}</p>
                  </div>
                  <StatusBadge status={note.status} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <a className="btn btn-secondary btn-sm" href={`/api/notes/${note.id}/file`} target="_blank" rel="noopener">Open file</a>
                  <ActionForm action={moderateNote} className="flex flex-wrap gap-2" toastErrors>
                    <input type="hidden" name="id" value={note.id} />
                    <input type="hidden" name="seen" value={note.updatedAt.toISOString()} />
                    {note.status !== "approved" && <Submit name="op" value="approve" className="btn btn-primary btn-sm"><Check className="size-4" />Approve</Submit>}
                    {note.status === "approved" && (
                      <Submit name="op" value={note.featured ? "unfeature" : "feature"} className="btn btn-secondary btn-sm">
                        <Star className={note.featured ? "size-4 fill-marker text-marker" : "size-4"} />{note.featured ? "Unfeature" : "Feature"}
                      </Submit>
                    )}
                  </ActionForm>
                  {note.status !== "rejected" && (
                    <Dialog title="Reject resource" description="The uploader sees this reason." triggerClassName="btn btn-secondary btn-sm" trigger={<><X className="size-4" />Reject</>}>
                      <ActionForm action={moderateNote} className="space-y-3">
                        <input type="hidden" name="id" value={note.id} />
                        <input type="hidden" name="op" value="reject" />
                        <Field label="Reason" name="reason" required maxLength={300} />
                        <div className="flex justify-end"><Submit className="btn btn-dark">Reject</Submit></div>
                      </ActionForm>
                    </Dialog>
                  )}
                  <ConfirmAction action={moderateNote} fields={{ id: note.id, op: "delete" }} trigger={<><Trash2 className="size-4" />Delete</>}
                    title="Delete this resource?" description="The file, its reviews and comments are removed permanently." confirmLabel="Delete permanently" />
                </div>
              </li>
            ))}
          </ul>
        )}
        <Pagination page={page} pages={pages} href={href} />
      </div>
    </>
  );
}
