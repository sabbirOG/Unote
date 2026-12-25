import { headers } from "next/headers";
import { unionAll } from "drizzle-orm/pg-core";
import { deviceHash } from "@/server/device";
import { and, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { Download, Eye, FileText, Pencil, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { ConfirmAction } from "@/components/confirm";
import { ActionForm, Field, FieldError, Submit } from "@/components/form";
import { NoteGrid } from "@/components/note-card";
import { LiveThread } from "@/components/live-thread";
import { CommentBody } from "@/components/comment-body";
import { Votes } from "@/components/votes";
import { QrButton } from "@/components/qr-button";
import { FollowButton } from "@/components/follow-button";
import { followingIds } from "@/server/follows";
import { withUsernames } from "@/server/people";
import { PdfViewer } from "@/components/pdf-viewer";
import { RatingInput } from "@/components/rating-input";
import { Reactions, ShareButton } from "@/components/reactions";
import { ReportDialog } from "@/components/report-dialog";
import { Breadcrumbs, JsonLd } from "@/components/seo";
import { Avatar, Stars, StatusBadge } from "@/components/ui";
import { db, schema } from "@/db";
import { FILE_TYPES } from "@/lib/constants";
import { courseSlug, noteJsonLd, noteTitle, pageMeta } from "@/lib/seo";
import { cn, formatBytes, formatDate, plural, canStillEdit } from "@/lib/utils";
import { addComment, deleteComment, deleteReview, saveReview } from "@/server/actions/community";
import { deleteNote } from "@/server/actions/notes";
import { getUser } from "@/server/auth";
import { canView, getNoteBySlug, selectCards } from "@/server/queries";
import { allow, clientIp } from "@/server/rate-limit";
import { sha256 } from "@/server/crypto";
import { getSettings } from "@/server/settings";
import { storage } from "@/server/storage";

const { notes, reviews, comments, commentVotes, guestVotes, profiles, likes, bookmarks, users } = schema;
type Props = { params: Promise<{ slug: string }> };
const TEXT_PREVIEW = 20_000;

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
    // The page is also drawn again after each vote, save and new comment. One reader is one view an hour.
    const reader = user?.id ?? sha256(`${await clientIp()} ${(await headers()).get("user-agent")}`);
    after(async () => {
      if (await allow(`view:${note.id}:${reader}`, 1, 3600)) await db.update(notes).set({ viewCount: sql`${notes.viewCount} + 1` }).where(eq(notes.id, note.id));
    });
  }

  const [reviewList, commentList, liked, saved, related, text] = await Promise.all([
    db.select({ id: reviews.id, userId: reviews.userId, rating: reviews.rating, body: reviews.body, createdAt: reviews.createdAt, name: profiles.displayName, username: profiles.username })
      .from(reviews).innerJoin(profiles, eq(profiles.userId, reviews.userId))
      .where(eq(reviews.noteId, note.id)).orderBy(desc(reviews.createdAt)).limit(50),
    db.select({ id: comments.id, parentId: comments.parentId, userId: comments.userId, body: comments.body, createdAt: comments.createdAt, editedAt: comments.editedAt, name: profiles.displayName, username: profiles.username })
      .from(comments).innerJoin(profiles, eq(profiles.userId, comments.userId))
      .where(eq(comments.noteId, note.id)).orderBy(desc(comments.createdAt)).limit(200),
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
      ? storage().read(note.fileKey).then((b) => b.toString("utf8"), () => null)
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

  // Suspended members have no page to link to.
  const named = [note.ownerId, ...reviewList.map((r) => r.userId), ...commentList.map((c) => c.userId), ...note.people.flatMap((p) => p.userId ?? [])];
  const suspended = new Set((await db.select({ id: users.id }).from(users).where(and(inArray(users.id, named), ne(users.status, "active")))).map((u) => u.id));
  const profile = (userId: string, username: string, className: string, children: React.ReactNode) =>
    suspended.has(userId) ? <span className={className}>{children}</span> : <Link href={`/u/${username}`} className={className}>{children}</Link>;

  const [people, followed] = await Promise.all([withUsernames(note.people), followingIds(user?.id)]);
  // Members' and visitors' votes, counted by the database. Without a vote of their own, people see this device's.
  const up = sql<number>`(count(*) filter (where value = 1))::int`.as("up");
  const down = sql<number>`(count(*) filter (where value = -1))::int`.as("down");
  const [cast, device] = await Promise.all([
    unionAll(
      db.select({ id: commentVotes.commentId, up, down, mine: sql<number | null>`max(value) filter (where ${commentVotes.userId} = ${user?.id ?? null}::uuid)`.as("mine") })
        .from(commentVotes).innerJoin(comments, eq(comments.id, commentVotes.commentId)).where(eq(comments.noteId, note.id)).groupBy(commentVotes.commentId),
      db.select({ id: sql<number>`${guestVotes.commentId}`.as("comment_id"), up, down, mine: sql<number | null>`null::int`.as("mine") })
        .from(guestVotes).innerJoin(comments, eq(comments.id, guestVotes.commentId)).where(eq(comments.noteId, note.id)).groupBy(guestVotes.commentId),
    ),
    deviceHash(),
  ]);
  const guestVoted = device ? await db.select({ noteId: guestVotes.noteId, commentId: guestVotes.commentId, value: guestVotes.value }).from(guestVotes)
    .leftJoin(comments, eq(comments.id, guestVotes.commentId)).where(and(eq(guestVotes.device, device), or(eq(guestVotes.noteId, note.id), eq(comments.noteId, note.id)))) : [];
  const tallies = new Map(commentList.map((c) => {
    const votes = cast.filter((t) => t.id === c.id);
    return [c.id, {
      up: votes.reduce((n, t) => n + t.up, 0), down: votes.reduce((n, t) => n + t.down, 0),
      mine: votes.find((t) => t.mine !== null)?.mine ?? guestVoted.find((g) => g.commentId === c.id)?.value ?? 0,
    }];
  }));

  // Newest comments first, each with its replies in the order they were written.
  const listed = new Set(commentList.map((c) => c.id));
  const threads = commentList.filter((c) => !c.parentId || !listed.has(c.parentId))
    .map((c) => ({ ...c, replies: commentList.filter((r) => r.parentId === c.id).reverse() }));
  const comment = (c: (typeof commentList)[number]) => (
    <div className="flex gap-3">
      <Avatar name={c.name} />
      <div className="min-w-0 flex-1">
        <p className="text-sm">{profile(c.userId, c.username, "font-semibold", c.name)} <span className="text-muted">· {formatDate(c.createdAt)}{c.editedAt && " · edited"}</span></p>
        <CommentBody noteId={note.id} id={c.id} name={c.name} body={c.body} canReply={Boolean(user)} canEdit={c.userId === user?.id && canStillEdit(c.createdAt)}
          votes={<Votes target="comment" id={c.id} tally={tallies.get(c.id) ?? { up: 0, down: 0, mine: 0 }} />} />
      </div>
      {c.userId !== user?.id && <ReportDialog noteId={note.id} commentId={c.id} />}
      {(c.userId === user?.id || user?.role === "admin") && (
        <ConfirmAction action={deleteComment} fields={{ id: c.id }} trigger={<Trash2 className="size-3.5" />} triggerLabel="Delete comment"
          triggerClassName="btn btn-ghost btn-sm" title="Delete comment?" description="Replies to it are removed too. This cannot be undone." confirmLabel="Delete" />
      )}
    </div>
  );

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
          {profile(note.ownerId, author.username, cn("flex max-w-full items-center gap-2 font-medium text-ink", !suspended.has(note.ownerId) && "hover:text-brand"),
            <><Avatar name={author.displayName} className="size-7" /><span className="min-w-0">{author.displayName}</span></>)}
          {!isOwner && !suspended.has(note.ownerId) && <FollowButton username={author.username} name={author.displayName} following={followed.has(note.ownerId)} signedIn={Boolean(user)} small />}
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
          ? <Reactions noteId={note.id} slug={note.slug} saved={saved.length > 0} votes={{ up: note.likeCount, down: note.downCount, mine: liked[0]?.value ?? guestVoted.find((g) => g.noteId)?.value ?? 0 }} signedIn={Boolean(user)} />
          : <ShareButton />}
        {approved && <QrButton />}
        <div className="ml-auto flex gap-2">
          {canManage && (
            <>
              <Link href={`/notes/${note.slug}/edit`} className="btn btn-secondary btn-sm"><Pencil className="size-4" />Edit</Link>
              <ConfirmAction action={deleteNote} fields={{ id: note.id }} trigger={<><Trash2 className="size-4" />Delete</>}
                title="Delete this resource?" description="The file, its reviews and comments are removed permanently." confirmLabel="Delete permanently" />
            </>
          )}
          {approved && !isOwner && <ReportDialog noteId={note.id} />}
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-8">
          <section aria-label="Preview">
            {mustSignIn ? (
              <div className="card p-10 text-center text-sm text-muted">Log in to preview this resource.</div>
            ) : note.fileExt === "pdf" ? (
              <PdfViewer url={`${fileUrl}?preview=1`} size={note.fileSize} preview={`/api/notes/${note.id}/preview`} canSavePreview={user?.role === "admin" || (isOwner && !approved)} />
            ) : text !== null ? (
              <pre className="card max-h-[75vh] overflow-auto p-5 font-mono text-sm leading-6 wrap-break-word whitespace-pre-wrap">{text.slice(0, TEXT_PREVIEW)}</pre>
            ) : (
              <div className="card p-10 text-center">
                <FileText className="mx-auto size-8 text-brand" />
                <p className="mt-3 font-semibold">{note.fileName}</p>
                <p className="mt-1 text-sm text-muted">{FILE_TYPES[note.fileExt]?.label} files have no in-browser preview. {signInToDownload ? "Log in and download it to open it." : "Download to open it."}</p>
              </div>
            )}
            {text && text.length > TEXT_PREVIEW && <p className="mt-2 text-sm text-muted">Only the start of this file is shown. {signInToDownload ? "Log in and download it" : "Download it"} to read the rest.</p>}
          </section>

          <section>
            <h2 className="text-xl font-semibold">About this resource</h2>
            <p className="mt-2 leading-7 whitespace-pre-line text-muted">{note.description}</p>
            {note.keywords && (
              <ul className="mt-4 flex flex-wrap gap-2" aria-label="Keywords">
                {note.keywords.split(",").map((k) => k.trim()).filter(Boolean).map((k, i) => (
                  <li key={i}><Link className="chip wrap-anywhere hover:text-brand" href={`/notes?q=${encodeURIComponent(k)}`}>#{k}</Link></li>
                ))}
              </ul>
            )}
          </section>

          {approved && (
            <>
              <section aria-labelledby="reviews">
                <h2 id="reviews" className="text-xl font-semibold">Reviews ({note.ratingCount})</h2>
                {user && !isOwner && (
                  <ActionForm key={mine?.id} action={saveReview} className="card mt-3 space-y-3 p-4">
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
                        <p className="flex flex-wrap items-center gap-2 text-sm">{profile(r.userId, r.username, "min-w-0 font-semibold", r.name)}<Stars value={r.rating} /><span className="text-muted">{formatDate(r.createdAt)}</span></p>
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
                  {threads.map((top) => (
                    <li key={top.id} className="py-4">
                      {comment(top)}
                      {top.replies.length > 0 && (
                        <ul className="mt-3 ml-5 space-y-3 border-l-2 border-line pl-4 sm:ml-12" aria-label={`Replies to ${top.name}`}>
                          {top.replies.map((r) => <li key={r.id}>{comment(r)}</li>)}
                        </ul>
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
                <dd className="min-w-0 text-right font-medium">{href ? <Link href={href} className="hover:text-brand">{value}</Link> : value}</dd>
              </div>
            ))}
            {people.length > 0 && (
              <div className="flex justify-between gap-4 px-4 py-3 text-sm">
                <dt className="text-muted">References</dt>
                <dd className="min-w-0 text-right font-medium">
                  {people.map((p, i) => (
                    <span key={p.username ?? p.name} className="break-words">{i > 0 && ", "}{p.username && !suspended.has(note.people[i].userId ?? "") ? <Link href={`/u/${p.username}`} className="text-brand hover:underline">{p.name}</Link> : p.name}</span>
                  ))}
                </dd>
              </div>
            )}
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
