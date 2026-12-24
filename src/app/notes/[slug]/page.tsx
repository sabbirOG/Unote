import { and, desc, eq, ne, or, sql } from "drizzle-orm";
import { Download, Eye, FileText, Pencil, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { ConfirmAction } from "@/components/confirm";
import { ActionForm, Field, FieldError, Submit } from "@/components/form";
import { NoteGrid } from "@/components/note-card";
import { LiveThread } from "@/components/live-thread";
import { PdfViewer } from "@/components/pdf-viewer";
import { RatingInput } from "@/components/rating-input";
import { Reactions, ShareButton } from "@/components/reactions";
import { ReportDialog } from "@/components/report-dialog";
import { Breadcrumbs, JsonLd } from "@/components/seo";
import { Avatar, Stars, StatusBadge } from "@/components/ui";
import { db, schema } from "@/db";
import { FILE_TYPES } from "@/lib/constants";
import { courseSlug, noteJsonLd, noteTitle, pageMeta } from "@/lib/seo";
import { formatBytes, formatDate, plural } from "@/lib/utils";
import { addComment, deleteComment, deleteReview, saveReview } from "@/server/actions/community";
import { deleteNote } from "@/server/actions/notes";
import { getUser } from "@/server/auth";
import { canView, getNoteBySlug, selectCards } from "@/server/queries";
import { getSettings } from "@/server/settings";
import { storage } from "@/server/storage";

const { notes, reviews, comments, profiles, likes, bookmarks } = schema;
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const row = await getNoteBySlug((await params).slug);
  if (!row || row.note.status !== "approved") return { title: "Resource", robots: { index: false } };
  return pageMeta({ title: noteTitle(row.note, row.university), description: row.note.description, path: `/notes/${row.note.slug}`, type: "article", ownImage: true });
}

export default async function NotePage({ params }: Props) {
  const row = await getNoteBySlug((await params).slug);
  const user = await getUser();
  if (!row || !canView(row.note, user)) notFound();
  const { note, author, subject, department, university, category, course } = row;
  const approved = note.status === "approved";
  const isOwner = user?.id === note.ownerId;
  const canManage = isOwner || user?.role === "admin";
  const fileUrl = `/api/notes/${note.id}/file`;
  const settings = await getSettings();
  const mustSignIn = !user && settings.requireLoginToDownload;
  const signInToDownload = mustSignIn || (!user && settings.downloadNeedsAccount);

  if (approved && !isOwner) {
    after(() => db.update(notes).set({ viewCount: sql`${notes.viewCount} + 1` }).where(eq(notes.id, note.id)));
  }

  const [reviewList, commentList, liked, saved, related, text] = await Promise.all([
    db.select({ id: reviews.id, userId: reviews.userId, rating: reviews.rating, body: reviews.body, createdAt: reviews.createdAt, name: profiles.displayName, username: profiles.username })
      .from(reviews).innerJoin(profiles, eq(profiles.userId, reviews.userId))
      .where(eq(reviews.noteId, note.id)).orderBy(desc(reviews.createdAt)).limit(50),
    db.select({ id: comments.id, userId: comments.userId, body: comments.body, createdAt: comments.createdAt, name: profiles.displayName, username: profiles.username })
      .from(comments).innerJoin(profiles, eq(profiles.userId, comments.userId))
      .where(eq(comments.noteId, note.id)).orderBy(desc(comments.createdAt)).limit(100),
    user ? db.select().from(likes).where(and(eq(likes.userId, user.id), eq(likes.noteId, note.id))) : [],
    user ? db.select().from(bookmarks).where(and(eq(bookmarks.userId, user.id), eq(bookmarks.noteId, note.id))) : [],
    selectCards()
      .where(and(eq(notes.status, "approved"), ne(notes.id, note.id), or(
        note.subjectId ? eq(notes.subjectId, note.subjectId) : undefined,
        note.courseCode ? eq(notes.courseCode, note.courseCode) : undefined,
        note.universityId ? eq(notes.universityId, note.universityId) : undefined,
      )))
      // Same course first, then same subject, then the rest of the university.
      .orderBy(sql`(case when ${notes.courseCode} <> '' and ${notes.courseCode} = ${note.courseCode} then 2 else 0 end) + (case when ${notes.subjectId} = ${note.subjectId} then 1 else 0 end) desc`, desc(notes.downloadCount)).limit(3),
    (note.fileExt === "txt" || note.fileExt === "md") && !mustSignIn
      ? storage().read(note.fileKey).then((b) => b.toString("utf8").slice(0, 20_000), () => null)
      : null,
  ]);

  const mine = reviewList.find((r) => r.userId === user?.id);
  const rating = note.ratingCount ? note.ratingSum / note.ratingCount : 0;
  const meta: Array<[string, string | null | undefined, string?]> = [
    ["University", university?.name, university ? `/universities/${university.slug}` : undefined],
    ["Department", department?.name, department ? `/notes?department=${department.slug}` : undefined],
    ["Subject", subject?.name, subject ? `/subjects/${subject.slug}` : undefined],
    ["Course", [note.courseCode, course?.title].filter(Boolean).join(" — "), approved && courseSlug(note.courseCode) ? `/courses/${courseSlug(note.courseCode)}` : undefined],
    ["Semester", note.semester ? String(note.semester) : null],
    ["Category", category?.name, category ? `/notes?category=${category.slug}` : undefined],
    ["File", `${FILE_TYPES[note.fileExt]?.label} · ${formatBytes(note.fileSize)}${note.pageCount ? ` · ${plural(note.pageCount, "page")}` : ""}`],
    ["Uploaded", formatDate(note.createdAt)],
  ];

  return (
    <div className="container-page py-8">
      <Breadcrumbs trail={[{ name: "Library", href: "/notes" }, ...(subject ? [{ name: subject.name, href: `/subjects/${subject.slug}` }] : []), { name: note.title, href: `/notes/${note.slug}` }]} />
      {approved && <JsonLd data={noteJsonLd(note, { author: author.displayName, username: author.username, subject: subject?.name, university: university?.name, category: category?.name })} />}

      {!approved && (
        <div className="card mb-6 flex flex-wrap items-center gap-3 border-marker bg-marker/10 p-4 text-sm">
          <StatusBadge status={note.status} />
          <p>{note.status === "pending" ? "Waiting for moderator approval. Only you and administrators can see this page." : `Not approved: ${note.rejectionReason}`}</p>
        </div>
      )}

      <header className="panel px-5 py-10 text-center sm:py-14">
        <h1 className="mx-auto max-w-4xl text-3xl font-semibold break-words sm:text-5xl">{note.title}</h1>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-muted">
          <Link href={`/u/${author.username}`} className="flex items-center gap-2 font-medium text-ink hover:text-brand">
            <Avatar name={author.displayName} className="size-7" />{author.displayName}
          </Link>
          <span className="flex items-center gap-1.5"><Stars value={rating} />{note.ratingCount ? `${rating.toFixed(1)} (${note.ratingCount})` : "No ratings yet"}</span>
          <span className="flex items-center gap-1"><Download className="size-4" />{plural(note.downloadCount, "download")}</span>
          <span className="flex items-center gap-1"><Eye className="size-4" />{plural(note.viewCount, "view")}</span>
        </div>
      </header>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {signInToDownload
          ? <Link className="btn btn-primary" href={`/login?next=/notes/${note.slug}`}><Download className="size-4" />Log in to download</Link>
          : <a className="btn btn-primary" href={`${fileUrl}?download=1`} download><Download className="size-4" />Download</a>}
        {approved
          ? <Reactions noteId={note.id} slug={note.slug} liked={liked.length > 0} saved={saved.length > 0} likeCount={note.likeCount} signedIn={Boolean(user)} />
          : <ShareButton />}
        <div className="ml-auto flex gap-2">
          {canManage && (
            <>
              <Link href={`/notes/${note.slug}/edit`} className="btn btn-secondary btn-sm"><Pencil className="size-4" />Edit</Link>
              <ConfirmAction action={deleteNote} fields={{ id: note.id }} trigger={<><Trash2 className="size-4" />Delete</>}
                title="Delete this resource?" description="The file, its reviews and comments are removed permanently." confirmLabel="Delete permanently" />
            </>
          )}
          {approved && user && !isOwner && <ReportDialog noteId={note.id} />}
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-8">
          <section aria-label="Preview">
            {mustSignIn ? (
              <div className="card p-10 text-center text-sm text-muted">Log in to preview this resource.</div>
            ) : note.fileExt === "pdf" ? (
              <PdfViewer url={`${fileUrl}?preview=1`} size={note.fileSize} preview={`/api/notes/${note.id}/preview`} canSavePreview={isOwner || user?.role === "admin"} />
            ) : text !== null ? (
              <pre className="card max-h-[75vh] overflow-auto p-5 font-mono text-sm leading-6 whitespace-pre-wrap">{text}</pre>
            ) : (
              <div className="card p-10 text-center">
                <FileText className="mx-auto size-8 text-brand" />
                <p className="mt-3 font-semibold">{note.fileName}</p>
                <p className="mt-1 text-sm text-muted">{FILE_TYPES[note.fileExt]?.label} files have no in-browser preview. {signInToDownload ? "Log in and download it to open it." : "Download to open it."}</p>
              </div>
            )}
          </section>

          <section>
            <h2 className="text-xl font-semibold">About this resource</h2>
            <p className="mt-2 leading-7 whitespace-pre-line text-muted">{note.description}</p>
            {note.keywords && (
              <ul className="mt-4 flex flex-wrap gap-2" aria-label="Keywords">
                {note.keywords.split(",").map((k) => k.trim()).filter(Boolean).map((k, i) => (
                  <li key={i}><Link className="chip hover:text-brand" href={`/notes?q=${encodeURIComponent(k)}`}>#{k}</Link></li>
                ))}
              </ul>
            )}
          </section>

          {approved && (
            <>
              <section aria-labelledby="reviews">
                <h2 id="reviews" className="text-xl font-semibold">Reviews ({note.ratingCount})</h2>
                {user && !isOwner && (
                  <ActionForm action={saveReview} className="card mt-3 space-y-3 p-4">
                    <input type="hidden" name="noteId" value={note.id} />
                    <div><RatingInput initial={mine?.rating} /><FieldError name="rating" /></div>
                    <Field as="textarea" label="Review" name="body" rows={2} maxLength={1000} defaultValue={mine?.body} optional />
                    <Submit>{mine ? "Update review" : "Post review"}</Submit>
                  </ActionForm>
                )}
                {!user && <p className="mt-2 text-sm text-muted"><Link className="link" href={`/login?next=/notes/${note.slug}`}>Log in</Link> to rate and review.</p>}
                {reviewList.length === 0 && <p className="mt-3 text-sm text-muted">No reviews yet.</p>}
                <ul className="mt-3 divide-y divide-line">
                  {reviewList.map((r) => (
                    <li key={r.id} className="flex gap-3 py-4">
                      <Avatar name={r.name} />
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm"><Link href={`/u/${r.username}`} className="font-semibold">{r.name}</Link><Stars value={r.rating} /><span className="text-muted">{formatDate(r.createdAt)}</span></p>
                        {r.body && <p className="mt-1 text-sm whitespace-pre-line">{r.body}</p>}
                      </div>
                      {(r.userId === user?.id || user?.role === "admin") && (
                        <ConfirmAction action={deleteReview} fields={{ id: r.id }} trigger={<Trash2 className="size-3.5" />} triggerLabel="Delete review"
                          triggerClassName="btn btn-ghost btn-sm" title="Delete review?" description="This cannot be undone." confirmLabel="Delete" />
                      )}
                    </li>
                  ))}
                </ul>
              </section>

              <section aria-labelledby="comments">
                <LiveThread noteId={note.id} />
                <h2 id="comments" className="text-xl font-semibold">Discussion ({commentList.length})</h2>
                {user ? (
                  <ActionForm action={addComment} className="mt-3 space-y-2" resetOnSuccess>
                    <input type="hidden" name="noteId" value={note.id} />
                    <Field as="textarea" label="Add a comment" name="body" rows={3} maxLength={1000} placeholder="Ask a question or add context" required />
                    <Submit>Post comment</Submit>
                  </ActionForm>
                ) : <p className="mt-2 text-sm text-muted"><Link className="link" href={`/login?next=/notes/${note.slug}`}>Log in</Link> to join the discussion.</p>}
                <ul className="mt-3 divide-y divide-line">
                  {commentList.map((c) => (
                    <li key={c.id} className="flex gap-3 py-4">
                      <Avatar name={c.name} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm"><Link href={`/u/${c.username}`} className="font-semibold">{c.name}</Link> <span className="text-muted">· {formatDate(c.createdAt)}</span></p>
                        <p className="mt-1 text-sm break-words whitespace-pre-line">{c.body}</p>
                      </div>
                      {user && c.userId !== user.id && <ReportDialog noteId={note.id} commentId={c.id} />}
                      {(c.userId === user?.id || user?.role === "admin") && (
                        <ConfirmAction action={deleteComment} fields={{ id: c.id }} trigger={<Trash2 className="size-3.5" />} triggerLabel="Delete comment"
                          triggerClassName="btn btn-ghost btn-sm" title="Delete comment?" description="This cannot be undone." confirmLabel="Delete" />
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}
        </div>

        <aside>
          <dl className="card divide-y divide-line lg:sticky lg:top-20">
            {meta.filter(([, value]) => value).map(([label, value, href]) => (
              <div key={label} className="flex justify-between gap-4 px-4 py-3 text-sm">
                <dt className="text-muted">{label}</dt>
                <dd className="text-right font-medium">{href ? <Link href={href} className="hover:text-brand">{value}</Link> : value}</dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>

      {related.length > 0 && (
        <section className="mt-14">
          <h2 className="mb-4 text-2xl font-semibold">Related resources</h2>
          <NoteGrid notes={related} />
        </section>
      )}
    </div>
  );
}
