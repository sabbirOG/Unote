"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import type { FormState } from "@/lib/constants";
import { isBlank, MAX_NOTEBOOK_BYTES, pagesSchema } from "@/lib/notebook";
import { logUser } from "../activity";
import { getUser } from "../auth";
import { allow } from "../rate-limit";
import { UNVERIFIED } from "../verify";

const { notebooks, adminActivities } = schema;

export async function publishNotebook(id: string | null, title: string, json: string): Promise<{ id: string } | { error: string }> {
  const user = await getUser();
  if (!user) return { error: "Log in to publish." };
  if (!user.verified) return { error: UNVERIFIED };
  const name = z.string().trim().min(3).max(120).safeParse(title);
  if (!name.success) return { error: "Give your notebook a title of at least 3 characters." };
  if (typeof json !== "string" || Buffer.byteLength(json) > MAX_NOTEBOOK_BYTES) return { error: "This notebook is too large to publish. Download it, or split it in two." };
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return { error: "This notebook could not be read." }; }
  const pages = pagesSchema.safeParse(raw);
  if (!pages.success) return { error: "This notebook has content that cannot be published." };
  if (pages.data.every(isBlank)) return { error: "Write something first." };
  if (!(await allow(`notebook:${user.id}`, 40, 3600))) return { error: "Publishing too often. Try again later." };

  const values = { title: name.data, pages: pages.data, updatedAt: new Date() };
  if (id !== null && !z.uuid().safeParse(id).success) return { error: "Notebook not found." };
  const [row] = id === null
    ? await db.insert(notebooks).values({ ...values, ownerId: user.id, universityId: user.universityId }).returning({ id: notebooks.id })
    : await db.update(notebooks).set(values).where(and(eq(notebooks.id, id), eq(notebooks.ownerId, user.id))).returning({ id: notebooks.id });
  if (!row) return { error: "You can only change your own notebooks." };
  await logUser(user.id, "notebook.publish", name.data);
  revalidatePath("/", "layout");
  return { id: row.id };
}

export async function deleteNotebook(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  const id = z.uuid().safeParse(form.get("id"));
  if (!user || !id.success) return { error: "Notebook not found." };
  const [book] = await db.select({ ownerId: notebooks.ownerId, title: notebooks.title }).from(notebooks).where(eq(notebooks.id, id.data));
  if (!book || (book.ownerId !== user.id && user.role !== "admin")) return { error: "You cannot delete this notebook." };
  await db.delete(notebooks).where(eq(notebooks.id, id.data));
  await logUser(user.id, "notebook.delete", book.title);
  if (book.ownerId !== user.id) await db.insert(adminActivities).values({ adminId: user.id, action: "notebook.delete", target: book.title, detail: "" });
  revalidatePath("/notebook");
  redirect("/notebook");
}
