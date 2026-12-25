"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { REPORT_REASONS, type FormState } from "@/lib/constants";
import { logUser } from "../activity";
import { getUser } from "../auth";
import { canStillEdit, EDIT_DAYS } from "@/lib/utils";
import { claimDevice } from "../device";
import { UNVERIFIED_STATE } from "../verify";
import { notify, notifyMany, notifyOnce, tellCommentRemoved } from "../notify";
import { publish } from "../realtime";
import { allow, clientIp, TOO_MANY } from "../rate-limit";
import { isUniqueViolation, parse } from "./shared";

const { notes, likes, bookmarks, reviews, comments, commentVotes, guestVotes, reports } = schema;
const SIGN_IN: FormState = { error: "Sign in to do that." };
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** Makes changes to one note's counts take turns. Two at once would each miss the other and store a wrong total. */
const lockNote = (tx: Tx, id: string) => tx.select({ id: notes.id }).from(notes).where(eq(notes.id, id)).for("no key update");
/** Tells everyone reading the note that its discussion changed. */
const changed = (noteId: string) => after(() => publish(noteId, { type: "thread" }));

async function approvedNote(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [note] = await db.select({ id: notes.id, slug: notes.slug, ownerId: notes.ownerId, title: notes.title }).from(notes)
    .where(and(eq(notes.id, id), eq(notes.status, "approved")));
  return note ?? null;
}

export async function toggleBookmark(noteId: string, on: boolean) {
  const user = await getUser();
  if (!user) return { error: "Sign in to do that." };
  const note = await approvedNote(noteId);
  if (!note) return { error: "This resource is not available." };
  if (!(await allow(`react:${user.id}`, 120, 600))) return { error: TOO_MANY };
  if (on) await db.insert(bookmarks).values({ userId: user.id, noteId }).onConflictDoNothing();
  else await db.delete(bookmarks).where(and(eq(bookmarks.userId, user.id), eq(bookmarks.noteId, noteId)));
  revalidatePath(`/notes/${note.slug}`);
  revalidatePath("/dashboard/saved");
  return { ok: true };
}

const ALREADY_VOTED = "This device has already voted on this.";

/**
 * 1 is up, -1 is down, 0 takes the vote back. No account is needed, but each device has one vote on each
 * thing, whoever is using it. Only upvotes are announced, and each once a day at most.
 */
export async function vote(target: "note" | "comment", id: string, value: number) {
  if (![-1, 0, 1].includes(value)) return { error: "That vote was not understood." };
  const [user, ip] = await Promise.all([getUser(), clientIp()]);
  const [comment] = target === "comment" ? await db.select().from(comments).where(eq(comments.id, Number(id) || 0)) : [];
  if (target === "comment" && !comment) return { error: "That comment was removed." };
  const note = await approvedNote(comment ? comment.noteId : id);
  if (!note) return { error: "This resource is not available." };
  if (!(await allow(user ? `react:${user.id}` : `react-ip:${ip}`, user ? 120 : 300, 600))) return { error: TOO_MANY };

  const device = await claimDevice();
  const table = comment ? commentVotes : likes;
  const same = comment ? eq(commentVotes.commentId, comment.id) : eq(likes.noteId, note.id);
  const guest = and(eq(guestVotes.device, device), comment ? eq(guestVotes.commentId, comment.id) : eq(guestVotes.noteId, note.id));
  // Someone else's account, or this person's before logging out, may have used this device's vote.
  const [used] = await db.select({ userId: table.userId }).from(table).where(and(same, eq(table.device, device)));
  if (used && used.userId !== user?.id) return { error: user ? ALREADY_VOTED : `${ALREADY_VOTED} Log in to change that vote.` };

  if (!user && value) {
    const [voted] = await db.select({ id: guestVotes.id }).from(guestVotes).where(guest);
    // Clearing cookies makes a device look new, so one network can only add so many. A campus shares one.
    if (!voted && !(await allow(`vote-new:${ip}:${comment?.id ?? note.id}`, 30, 86_400))) return { error: "Too many votes from this network today. Log in to vote." };
  }
  try {
    await db.transaction(async (tx) => {
      if (!comment) await lockNote(tx, note.id);
      // A vote made here before logging in becomes the account's.
      if (user || !value) await tx.delete(guestVotes).where(guest);
      if (user && !value) await tx.delete(table).where(and(eq(table.userId, user.id), same));
      else if (user && comment) {
        await tx.insert(commentVotes).values({ userId: user.id, commentId: comment.id, value, device })
          .onConflictDoUpdate({ target: [commentVotes.userId, commentVotes.commentId], set: { value } });
      } else if (user) {
        await tx.insert(likes).values({ userId: user.id, noteId: note.id, value, device })
          .onConflictDoUpdate({ target: [likes.userId, likes.noteId], set: { value } });
      } else if (value) {
        await tx.insert(guestVotes).values({ device, value, ...(comment ? { commentId: comment.id } : { noteId: note.id }) })
          .onConflictDoUpdate({ target: [comment ? guestVotes.commentId : guestVotes.noteId, guestVotes.device], set: { value } });
      }
      if (comment) return;
      // Recount rather than increment so the counters can never drift.
      const count = (v: number) => sql`(select count(*) from ${likes} where ${likes.noteId} = ${note.id} and ${likes.value} = ${v}) + (select count(*) from ${guestVotes} where ${guestVotes.noteId} = ${note.id} and ${guestVotes.value} = ${v})`;
      await tx.update(notes).set({ likeCount: count(1), downCount: count(-1) }).where(eq(notes.id, note.id));
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { error: ALREADY_VOTED };
    throw err;
  }
  if (comment) changed(note.id);

  const owner = comment ? comment.userId : note.ownerId;
  if (value === 1 && owner !== user?.id) {
    const message = `${user?.displayName ?? "Someone"} upvoted your ${comment ? "comment on" : "upload"} “${note.title}”.`;
    const link = `/notes/${note.slug}${comment ? "#comments" : ""}`;
    await notifyOnce(owner, message, link, { kind: "upvote", actor: user?.displayName ?? "" }, 1);
  }
  revalidatePath(`/notes/${note.slug}`);
  return { ok: true };
}

async function refreshRating(tx: Tx, noteId: string) {
  await tx.update(notes).set({
    ratingSum: sql`(select coalesce(sum(${reviews.rating}), 0) from ${reviews} where ${reviews.noteId} = ${noteId})`,
    ratingCount: sql`(select count(*) from ${reviews} where ${reviews.noteId} = ${noteId})`,
  }).where(eq(notes.id, noteId));
}

export async function saveReview(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return SIGN_IN;
  if (!user.verified) return UNVERIFIED_STATE;
  const { data, error } = parse(z.object({
    noteId: z.uuid(),
    rating: z.preprocess(Number, z.number("Choose a star rating").int().min(1, "Choose a star rating").max(5)),
    body: z.string().trim().max(1000).default(""),
  }), form);
  if (error) return error;
  const note = await approvedNote(data.noteId);
  if (!note) return { error: "This resource is not available." };
  if (note.ownerId === user.id) return { error: "You cannot review your own upload." };
  if (!(await allow(`review:${user.id}`, 30, 3600))) return { error: TOO_MANY };
  const [saved] = await db.transaction(async (tx) => {
    await lockNote(tx, note.id);
    const row = await tx.insert(reviews).values({ ...data, userId: user.id }).onConflictDoUpdate({
      target: [reviews.userId, reviews.noteId],
      set: { rating: data.rating, body: data.body, createdAt: new Date() },
      // Zero on a row that was just made rather than changed.
    }).returning({ isNew: sql<boolean>`xmax = 0` });
    await refreshRating(tx, note.id);
    return row;
  });
  changed(note.id);
  await logUser(user.id, "review.save", note.title);
  if (saved.isNew) {
    const stars = `${data.rating} ${data.rating === 1 ? "star" : "stars"}`;
    await notifyOnce(note.ownerId, `${user.displayName} reviewed “${note.title}” and gave it ${stars}.`, `/notes/${note.slug}#reviews`, { kind: "comment", actor: user.displayName });
  }
  revalidatePath(`/notes/${note.slug}`);
  return { ok: "Your review is saved." };
}

export async function deleteReview(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return SIGN_IN;
  const [review] = await db.select().from(reviews).where(eq(reviews.id, Number(form.get("id")) || 0));
  if (!review || (review.userId !== user.id && user.role !== "admin")) return { error: "You cannot remove that review." };
  await db.transaction(async (tx) => {
    await lockNote(tx, review.noteId);
    await tx.delete(reviews).where(eq(reviews.id, review.id));
    await refreshRating(tx, review.noteId);
  });
  changed(review.noteId);
  revalidatePath("/notes", "layout");
  return { ok: "Review removed." };
}

export async function addComment(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return SIGN_IN;
  if (!user.verified) return UNVERIFIED_STATE;
  const { data, error } = parse(z.object({
    noteId: z.uuid(),
    body: z.string().trim().min(2, "Write a little more").max(1000),
    replyTo: z.preprocess((v) => (v ? Number(v) : null), z.number().int().positive().nullable()),
  }), form);
  if (error) return error;
  const note = await approvedNote(data.noteId);
  if (!note) return { error: "This resource is not available." };
  if (!(await allow(`comment:${user.id}`, 20, 600))) return { error: TOO_MANY };
  const { replyTo, ...values } = data;
  const [target] = replyTo ? await db.select().from(comments).where(and(eq(comments.id, replyTo), eq(comments.noteId, note.id))) : [];
  if (replyTo && !target) return { error: "That comment was removed." };
  await db.insert(comments).values({ ...values, userId: user.id, parentId: target ? target.parentId ?? target.id : null });
  await logUser(user.id, "comment.add", note.title);
  changed(note.id);
  // A reply tells the person answered; a new comment tells others who joined. The uploader hears of both.
  const link = `/notes/${note.slug}#comments`;
  if (target) {
    if (target.userId !== user.id) await notify(target.userId, `${user.displayName} replied to your comment on “${note.title}”.`, link, { kind: "reply", actor: user.displayName });
  } else {
    try {
      const joined = await db.selectDistinct({ id: comments.userId }).from(comments)
        .where(and(eq(comments.noteId, note.id), ne(comments.userId, user.id), ne(comments.userId, note.ownerId))).limit(30);
      await notifyMany(joined.map((other) => other.id), `${user.displayName} also commented on “${note.title}”.`, link, { kind: "comment", actor: user.displayName });
    } catch (err) {
      console.error("[notify] not saved", err); // The comment itself is posted.
    }
  }
  if (note.ownerId !== user.id && note.ownerId !== target?.userId) await notify(note.ownerId, `${user.displayName} commented on “${note.title}”.`, link, { kind: "comment", actor: user.displayName });
  revalidatePath(`/notes/${note.slug}`);
  return { ok: target ? "Reply posted." : "Comment posted." };
}

export async function editComment(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return SIGN_IN;
  if (!user.verified) return UNVERIFIED_STATE;
  const { data, error } = parse(z.object({
    commentId: z.preprocess((v) => Number(v), z.number().int().positive()),
    body: z.string().trim().min(2, "Write a little more").max(1000),
  }), form);
  if (error) return error;
  const [comment] = await db.select().from(comments).where(eq(comments.id, data.commentId));
  // Only the writer: not even an admin puts words in someone's mouth.
  if (!comment || comment.userId !== user.id) return { error: "You cannot edit that comment." };
  if (!canStillEdit(comment.createdAt)) return { error: `Comments can be edited for ${EDIT_DAYS} days.` };
  if (!(await allow(`comment:${user.id}`, 20, 600))) return { error: TOO_MANY };
  if (data.body !== comment.body) {
    await db.update(comments).set({ body: data.body, editedAt: new Date() }).where(eq(comments.id, comment.id));
    changed(comment.noteId);
    revalidatePath("/notes", "layout");
  }
  return { ok: "Comment updated." };
}

export async function deleteComment(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return SIGN_IN;
  const [comment] = await db.select().from(comments).where(eq(comments.id, Number(form.get("id")) || 0));
  if (!comment || (comment.userId !== user.id && user.role !== "admin")) return { error: "You cannot remove that comment." };
  await db.delete(comments).where(eq(comments.id, comment.id));
  changed(comment.noteId);
  if (comment.userId !== user.id) await tellCommentRemoved(comment);
  revalidatePath("/notes", "layout");
  return { ok: "Comment removed." };
}

export async function reportContent(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  const { data, error } = parse(z.object({
    noteId: z.uuid(),
    commentId: z.preprocess((v) => (v ? Number(v) : null), z.number().int().positive().nullable()),
    reason: z.enum(Object.keys(REPORT_REASONS) as [string, ...string[]], "Choose a reason"),
    details: z.string().trim().max(1000).default(""),
  }), form);
  if (error) return error;
  const note = await approvedNote(data.noteId);
  if (!note) return { error: "This resource is not available." };
  let author = note.ownerId;
  if (data.commentId) {
    const [comment] = await db.select({ noteId: comments.noteId, userId: comments.userId }).from(comments).where(eq(comments.id, data.commentId));
    if (comment?.noteId !== note.id) return { error: "That comment no longer exists." };
    author = comment.userId;
  }
  if (!(await allow(`report:${user?.id ?? (await clientIp())}`, 10, 3600))) return { error: TOO_MANY };
  // Without an account, one report from each device about each thing.
  if (!user && !(await allow(`report-device:${await claimDevice()}:${data.commentId ?? note.id}`, 1, 30 * 86_400))) return { error: "You have already reported this. A moderator will review it." };
  await db.insert(reports).values({ ...data, reporterId: user?.id ?? null });
  if (user) await logUser(user.id, "report.send", note.title);
  // The author is warned once a month at most about the same thing, so reports cannot be used to pester them,
  // and never learns who sent it or what they wrote.
  if (author !== user?.id) {
    await notifyOnce(author, `Your ${data.commentId ? "comment on" : "upload"} “${note.title}” was reported. A moderator will look at it. If it breaks the community guidelines, it will be removed.`,
      data.commentId ? `/notes/${note.slug}#comments` : `/notes/${note.slug}`, { kind: "warning" }, 30);
  }
  return { ok: "Thank you. A moderator will review your report." };
}
