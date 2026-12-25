"use client";

import { Flag } from "lucide-react";
import { REPORT_REASONS } from "@/lib/constants";
import { reportContent } from "@/server/actions/community";
import { Dialog } from "./dialog";
import { ActionForm, Field, Submit } from "./form";

export function ReportDialog({ noteId, commentId }: { noteId: string; commentId?: number }) {
  return (
    <Dialog
      title={commentId ? "Report comment" : "Report resource"}
      description="A moderator reviews each report. The author is told it was reported, but never by whom."
      triggerClassName="btn btn-ghost btn-sm"
      triggerLabel={commentId ? "Report comment" : undefined}
      trigger={commentId ? <Flag className="size-3.5" /> : <><Flag className="size-4" />Report</>}
    >
      <ActionForm action={reportContent} className="space-y-3" inlineSuccess resetOnSuccess>
        <input type="hidden" name="noteId" value={noteId} />
        <input type="hidden" name="commentId" value={commentId ?? ""} />
        <Field as="select" label="Reason" name="reason" defaultValue="" required>
          <option value="" disabled>Choose a reason</option>
          {Object.entries(REPORT_REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Field>
        <Field as="textarea" label="Details" name="details" rows={3} maxLength={1000} optional />
        <div className="flex justify-end"><Submit>Send report</Submit></div>
      </ActionForm>
    </Dialog>
  );
}
