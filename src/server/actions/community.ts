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
import { UNVERIFIED, UNVERIFIED_STATE } from "../verify";
import { notify, notifyOnce } from "../notify";
import { publish } from "../realtime";
import { allow, TOO_MANY } from "../rate-limit";
import { parse } from "./shared";

const { notes, likes, bookmarks, reviews, comments, commentVotes, reports } = schema;
const SIGN_IN: FormState = { error: "Sign in to do that." };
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

/** 1 is up, -1 is down, 0 takes the vote back. Only upvotes are announced, and each once a day at most. */
export async function vote(target: "note" | "comment", id: string, value: number) {
  const user = await getUser();
  if (!user) return { error: "Sign in to do that." };
  if (!user.verified) return { error: UNVERIFIED };
  if (![-1, 0, 1].includes(value)) return { error: "That vote was not understood." };
  const [comment] = target === "comment" ? await db.select().from(comments).where(eq(comments.id, Number(id) || 0)) : [];
  if (target === "comment" && !comment) return { error: "That comment was removed." };
  const note = await approvedNote(comment ? comment.noteId : id);
  if (!note) return { error: "This resource is not available." };
  if (!(await allow(`react:${user.id}`, 120, 600))) return { error: TOO_MANY };

  if (comment) {
    if (value) {
      await db.insert(commentVotes).values({ userId: user.id, commentId: comment.id, value })
        .onConflictDoUpdate({ target: [commentVotes.userId, commentVotes.commentId], set: { value } });
    } else await db.delete(commentVotes).where(and(eq(commentVotes.userId, user.id), eq(commentVotes.commentId, comment.id)));
    changed(note.id);
  } else {
    if (value) {
      await db.insert(likes).values({ userId: user.id, noteId: note.id, value })
        .onConflictDoUpdate({ target: [likes.userId, likes.noteId], set: { value } });
    } else await db.delete(likes).where(and(eq(likes.userId, user.id), eq(likes.noteId, note.id)));
    // Recount rather than increment so the counters can never drift.
    await db.update(notes).set({
      likeCount: sql`(select count(*) from ${likes} where ${likes.noteId} = ${note.id} and ${likes.value} = 1)`,
      downCount: sql`(select count(*) from ${likes} where ${likes.noteId} = ${note.id} and ${likes.value} = -1)`,
    }).where(eq(notes.id, note.id));
  }

  const owner = comment ? comment.userId : note.ownerId;
  if (value === 1 && owner !== user.id) {
    const message = `${user.displayName} upvoted your ${comment ? "comment on" : "upload"} “${note.title}”.`;
    const link = `/notes/${note.slug}${comment ? "#comments" : ""}`;
    await notifyOnce(owner, message, link, { kind: "upvote", actor: user.displayName }, 1);
  }
  revalidatePath(`/notes/${note.slug}`);
  return { ok: true };
}

async function refreshRating(noteId: string) {
  await db.update(notes).set({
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
  await db.insert(reviews).values({ ...data, userId: user.id }).onConflictDoUpdate({
    target: [reviews.userId, reviews.noteId],
    set: { rating: data.rating, body: data.body, createdAt: new Date() },
  });
  await refreshRating(note.id);
  changed(note.id);
  await logUser(user.id, "review.save", note.title);
  revalidatePath(`/notes/${note.slug}`);
  return { ok: "Your review is saved." };
}

export async function deleteReview(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return SIGN_IN;
  const [review] = await db.select().from(reviews).where(eq(reviews.id, Number(form.get("id")) || 0));
  if (!review || (review.userId !== user.id && user.role !== "admin")) return { error: "You cannot remove that review." };
  await db.delete(reviews).where(eq(reviews.id, review.id));
  await refreshRating(review.noteId);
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
    const joined = await db.selectDistinct({ id: comments.userId }).from(comments)
      .where(and(eq(comments.noteId, note.id), ne(comments.userId, user.id), ne(comments.userId, note.ownerId))).limit(30);
    for (const other of joined) await notify(other.id, `${user.displayName} also commented on “${note.title}”.`, link, { kind: "comment", actor: user.displayName });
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
  revalidatePath("/notes", "layout");
  return { ok: "Comment removed." };
}

export async function reportContent(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return SIGN_IN;
  if (!user.verified) return UNVERIFIED_STATE;
  const { data, error } = parse(z.object({
    noteId: z.uuid(),
    commentId: z.preprocess((v) => (v ? Number(v) : null), z.number().int().positive().nullable()),
    reason: z.enum(Object.keys(REPORT_REASONS) as [string, ...string[]], "Choose a reason"),
    details: z.string().trim().max(1000).default(""),
  }), form);
  if (error) return error;
  const note = await approvedNote(data.noteId);
  if (!note) return { error: "This resource is not available." };
  if (data.commentId) {
    const [comment] = await db.select({ noteId: comments.noteId }).from(comments).where(eq(comments.id, data.commentId));
    if (comment?.noteId !== note.id) return { error: "That comment no longer exists." };
  }
  if (!(await allow(`report:${user.id}`, 10, 3600))) return { error: TOO_MANY };
  await db.insert(reports).values({ ...data, reporterId: user.id });
  await logUser(user.id, "report.send", note.title);
  return { ok: "Thank you. A moderator will review your report." };
}
