import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { ActionForm, Submit } from "@/components/form";
import { EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { db, schema } from "@/db";
import { REPORT_REASONS } from "@/lib/constants";
import { formatDate } from "@/lib/utils";
import { handleReport } from "@/server/actions/admin";
import { requireAdmin } from "@/server/auth";

const { reports, notes, comments, profiles } = schema;

export default async function AdminReports() {
  await requireAdmin();
  const list = await db
    .select({ report: reports, title: notes.title, slug: notes.slug, comment: comments.body, reporter: profiles.displayName })
    .from(reports)
    .innerJoin(notes, eq(notes.id, reports.noteId))
    .leftJoin(comments, eq(comments.id, reports.commentId))
    .leftJoin(profiles, eq(profiles.userId, reports.reporterId))
    .orderBy(desc(eq(reports.status, "open")), desc(reports.createdAt))
    .limit(100);
  return (
    <>
      <PageHeader title="Reports" description="Open reports are listed first." />
      <div className="mt-6">
        {!list.length ? <EmptyState title="No reports">Nothing has been flagged.</EmptyState> : (
          <ul className="card divide-y divide-line">
            {list.map(({ report, title, slug, comment, reporter }) => (
              <li key={report.id} className="space-y-2 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={report.status} />
                  <strong className="text-sm">{REPORT_REASONS[report.reason as keyof typeof REPORT_REASONS] ?? report.reason}</strong>
                  <span className="text-sm text-muted">by {reporter ?? "a visitor without an account"} · {formatDate(report.createdAt)}</span>
                </div>
                <p className="text-sm">{report.commentId ? "Comment on " : "Resource: "}<Link href={`/notes/${slug}`} className="link">{title}</Link></p>
                {comment && <blockquote className="border-l-2 border-line pl-3 text-sm text-muted">{comment}</blockquote>}
                {report.details && <p className="text-sm">{report.details}</p>}
                {report.status === "open" && (
                  <ActionForm action={handleReport} className="flex flex-wrap gap-2" toastErrors>
                    <input type="hidden" name="id" value={report.id} />
                    {report.commentId
                      ? <Submit name="op" value="remove-comment" className="btn btn-danger btn-sm">Remove comment</Submit>
                      : <Submit name="op" value="unpublish" className="btn btn-danger btn-sm">Unpublish resource</Submit>}
                    <Submit name="op" value="resolve" className="btn btn-secondary btn-sm">Mark resolved</Submit>
                    <Submit name="op" value="dismiss" className="btn btn-ghost btn-sm">Dismiss</Submit>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
