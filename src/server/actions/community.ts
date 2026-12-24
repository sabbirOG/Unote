"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { REPORT_REASONS, type FormState } from "@/lib/constants";
import { logUser } from "../activity";
import { getUser } from "../auth";
import { notify } from "../notify";
import { publish } from "../realtime";
import { allow, TOO_MANY } from "../rate-limit";
import { parse } from "./shared";

const { notes, likes, bookmarks, reviews, comments, reports } = schema;
const SIGN_IN: FormState = { error: "Sign in to do that." };
/** Tells everyone reading the note that its discussion changed. */
const changed = (noteId: string) => after(() => publish(noteId, { type: "thread" }));

async function approvedNote(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [note] = await db.select({ id: notes.id, slug: notes.slug, ownerId: notes.ownerId, title: notes.title }).from(notes)
    .where(and(eq(notes.id, id), eq(notes.status, "approved")));
  return note ?? null;
}

export async function toggleReaction(kind: "like" | "bookmark", noteId: string, on: boolean) {
  const user = await getUser();
  if (!user) return { error: "Sign in to do that." };
  const note = await approvedNote(noteId);
  if (!note) return { error: "This resource is not available." };
  if (!(await allow(`react:${user.id}`, 120, 600))) return { error: TOO_MANY };
  const table = kind === "like" ? likes : bookmarks;
  if (on) await db.insert(table).values({ userId: user.id, noteId }).onConflictDoNothing();
  else await db.delete(table).where(and(eq(table.userId, user.id), eq(table.noteId, noteId)));
  if (kind === "like") {
    // Recount rather than increment so the counter can never drift.
    await db.update(notes)
      .set({ likeCount: sql`(select count(*) from ${likes} where ${likes.noteId} = ${noteId})` })
      .where(eq(notes.id, noteId));
  }
  revalidatePath(`/notes/${note.slug}`);
  revalidatePath("/dashboard/saved");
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
  const { data, error } = parse(z.object({
    noteId: z.uuid(),
    body: z.string().trim().min(2, "Write a little more").max(1000),
  }), form);
  if (error) return error;
  const note = await approvedNote(data.noteId);
  if (!note) return { error: "This resource is not available." };
  if (!(await allow(`comment:${user.id}`, 20, 600))) return { error: TOO_MANY };
  await db.insert(comments).values({ ...data, userId: user.id });
  await logUser(user.id, "comment.add", note.title);
  changed(note.id);
  // The uploader hears of every comment; others who joined the discussion hear of replies.
  const joined = await db.selectDistinct({ id: comments.userId }).from(comments)
    .where(and(eq(comments.noteId, note.id), ne(comments.userId, user.id), ne(comments.userId, note.ownerId))).limit(30);
  for (const other of joined) await notify(other.id, `${user.displayName} also commented on “${note.title}”.`, `/notes/${note.slug}`);
  if (note.ownerId !== user.id) await notify(note.ownerId, `${user.displayName} commented on “${note.title}”.`, `/notes/${note.slug}`);
  revalidatePath(`/notes/${note.slug}`);
  return { ok: "Comment posted." };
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
