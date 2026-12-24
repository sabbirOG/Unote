"use client";

import { Pencil, Reply } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { FormState } from "@/lib/constants";
import { addComment, editComment } from "@/server/actions/community";
import { ActionForm, Field, Submit } from "./form";

/** A comment's words, with buttons to answer it and, for its writer, to change it. */
export function CommentBody({ noteId, id, name, body, canReply, canEdit, votes }: {
  noteId: string; id: number; name: string; body: string; canReply: boolean; canEdit: boolean; votes: ReactNode;
}) {
  const [open, setOpen] = useState<"reply" | "edit" | null>(null);
  // Closes the form once the server has accepted what was written.
  const closing = (action: typeof addComment) => async (state: FormState, form: FormData) => {
    const result = await action(state, form);
    if (result?.ok) setOpen(null);
    return result;
  };
  const cancel = <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(null)}>Cancel</button>;
  const link = "inline-flex items-center gap-1 py-1 text-sm font-semibold text-muted hover:text-ink";

  if (open === "edit") {
    return (
      <ActionForm action={closing(editComment)} className="mt-2 space-y-2">
        <input type="hidden" name="commentId" value={id} />
        <Field as="textarea" label="Edit your comment" name="body" rows={3} maxLength={1000} defaultValue={body} required autoFocus />
        <div className="flex gap-2"><Submit className="btn btn-primary btn-sm">Save changes</Submit>{cancel}</div>
      </ActionForm>
    );
  }
  return (
    <>
      <p className="mt-1 text-sm break-words whitespace-pre-line">{body}</p>
      {open === "reply" ? (
        <ActionForm action={closing(addComment)} className="mt-2 space-y-2">
          <input type="hidden" name="noteId" value={noteId} />
          <input type="hidden" name="replyTo" value={id} />
          <Field as="textarea" label={`Reply to ${name}`} name="body" rows={2} maxLength={1000} required autoFocus />
          <div className="flex gap-2"><Submit className="btn btn-primary btn-sm">Post reply</Submit>{cancel}</div>
        </ActionForm>
      ) : (
        <div className="flex flex-wrap items-center gap-4">
          {votes}
          {canReply && <button type="button" onClick={() => setOpen("reply")} className={link} aria-label={`Reply to ${name}`}><Reply className="size-3.5" aria-hidden /> Reply</button>}
          {canEdit && <button type="button" onClick={() => setOpen("edit")} className={link}><Pencil className="size-3.5" aria-hidden /> Edit</button>}
        </div>
      )}
    </>
  );
}
