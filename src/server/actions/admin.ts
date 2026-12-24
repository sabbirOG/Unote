"use server";

import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { HARD_MAX_UPLOAD_MB, type FormState } from "@/lib/constants";
import { slugify } from "@/lib/utils";
import { getUser } from "../auth";
import { notify, notifyEveryone } from "../notify";
import { tellFollowers } from "../follows";
import { tellPeople } from "../people";
import { publish } from "../realtime";
import { allow, TOO_MANY } from "../rate-limit";
import { announce } from "../seo";
import { previewKey, storage } from "../storage";
import { isUniqueViolation, parse } from "./shared";

const { users, sessions, notes, reports, comments, adminActivities, settings, universities, departments, subjects, courses, categories, pads } = schema;

async function admin() {
  const user = await getUser();
  return user?.role === "admin" ? user : null;
}
const DENIED: FormState = { error: "Administrator access is required." };

async function log(adminId: string, action: string, target: string, detail = "") {
  await db.insert(adminActivities).values({ adminId, action, target, detail });
}

export async function moderateNote(_: FormState, form: FormData): Promise<FormState> {
  const me = await admin();
  if (!me) return DENIED;
  const { data, error } = parse(z.object({
    id: z.uuid(),
    op: z.enum(["approve", "reject", "feature", "unfeature", "delete"]),
    reason: z.string().trim().max(300).default(""),
  }), form);
  if (error) return error;
  const [note] = await db.select().from(notes).where(eq(notes.id, data.id));
  if (!note) return { error: "That resource no longer exists." };

  if (data.op === "delete") {
    await db.delete(notes).where(eq(notes.id, note.id));
    await storage().remove(note.fileKey).catch((err) => console.error("Could not remove file", err));
    await storage().remove(previewKey(note.id)).catch((err) => console.error("Could not remove preview", err));
  } else if (data.op === "approve") {
    await db.update(notes).set({ status: "approved", rejectionReason: "" }).where(eq(notes.id, note.id));
    announce(note);
    await tellPeople(note, note.people);
    await tellFollowers(note);
  } else if (data.op === "reject") {
    if (data.reason.length < 3) return { error: "Give the uploader a short reason." };
    await db.update(notes).set({ status: "rejected", rejectionReason: data.reason, featured: false }).where(eq(notes.id, note.id));
  } else {
    await db.update(notes).set({ featured: data.op === "feature" }).where(eq(notes.id, note.id));
  }
  await log(me.id, `resource.${data.op}`, note.title, data.reason);
  const news = {
    approve: note.status === "approved" ? null : [`Your upload “${note.title}” was approved.`, `/notes/${note.slug}`],
    reject: [`Your upload “${note.title}” was rejected: ${data.reason}`, `/notes/${note.slug}`],
    delete: [`Your upload “${note.title}” was removed by a moderator.`, "/dashboard/uploads"],
    feature: null,
    unfeature: null,
  }[data.op];
  if (news && note.ownerId !== me.id) await notify(note.ownerId, news[0], news[1], { kind: data.op === "approve" ? "approved" : "rejected" });
  revalidatePath("/", "layout");
  const done = { approve: "approved", reject: "rejected", feature: "featured", unfeature: "removed from featured", delete: "deleted" };
  return { ok: `Resource ${done[data.op]}.` };
}

export async function manageUser(_: FormState, form: FormData): Promise<FormState> {
  const me = await admin();
  if (!me) return DENIED;
  const { data, error } = parse(z.object({ id: z.uuid(), op: z.enum(["suspend", "activate", "promote", "demote"]) }), form);
  if (error) return error;
  if (data.id === me.id) return { error: "You cannot change your own account here." };
  const change = {
    suspend: { status: "suspended" as const },
    activate: { status: "active" as const },
    promote: { role: "admin" as const },
    demote: { role: "user" as const },
  }[data.op];
  const [user] = await db.update(users).set(change).where(eq(users.id, data.id)).returning({ email: users.email });
  if (!user) return { error: "That user no longer exists." };
  if (data.op === "suspend") await db.delete(sessions).where(eq(sessions.userId, data.id));
  await log(me.id, `user.${data.op}`, user.email);
  revalidatePath("/admin", "layout");
  return { ok: "User updated." };
}

export async function handleReport(_: FormState, form: FormData): Promise<FormState> {
  const me = await admin();
  if (!me) return DENIED;
  const { data, error } = parse(z.object({
    id: z.preprocess(Number, z.number().int()),
    op: z.enum(["dismiss", "resolve", "remove-comment", "unpublish"]),
  }), form);
  if (error) return error;
  const [report] = await db.select().from(reports).where(eq(reports.id, data.id));
  if (!report) return { error: "That report no longer exists." };

  await db.update(reports)
    .set({ status: data.op === "dismiss" ? "dismissed" : "resolved", resolvedAt: new Date() })
    .where(eq(reports.id, report.id));
  // Removing a comment cascades to its reports, so the status update happens first.
  if (data.op === "remove-comment" && report.commentId) await db.delete(comments).where(eq(comments.id, report.commentId));
  if (data.op === "remove-comment") after(() => publish(report.noteId, { type: "thread" }));
  if (data.op === "unpublish") {
    await db.update(notes).set({ status: "rejected", rejectionReason: "Removed after a community report.", featured: false })
      .where(eq(notes.id, report.noteId));
    const [note] = await db.select({ ownerId: notes.ownerId, title: notes.title, slug: notes.slug }).from(notes).where(eq(notes.id, report.noteId));
    if (note && note.ownerId !== me.id) await notify(note.ownerId, `Your upload “${note.title}” was removed after a community report.`, `/notes/${note.slug}`);
  }
  await log(me.id, `report.${data.op}`, `Report #${report.id}`);
  if (report.reporterId && report.reporterId !== me.id) {
    await notify(report.reporterId, data.op === "dismiss" ? "We looked at your report and found nothing against the guidelines. Thank you for telling us." : "We acted on your report. Thank you for telling us.", "/guidelines");
  }
  revalidatePath("/", "layout");
  return { ok: "Report handled." };
}

const TAXONOMY = { university: universities, department: departments, subject: subjects, course: courses, category: categories };
type Kind = keyof typeof TAXONOMY;
const kind = z.enum(Object.keys(TAXONOMY) as [Kind, ...Kind[]]);
const optionalId = z.preprocess((v) => (v ? Number(v) : null), z.number().int().positive().nullable());
const name = z.string().trim().min(2, "Enter a name").max(120);

export async function saveTaxonomy(_: FormState, form: FormData): Promise<FormState> {
  const me = await admin();
  if (!me) return DENIED;
  const type = kind.safeParse(form.get("kind"));
  if (!type.success) return { error: "Unknown type." };
  const id = Number(form.get("id")) || null;

  const { data, error } = parse(
    type.data === "course"
      ? z.object({ title: name, code: z.string().trim().toUpperCase().min(2, "Enter a code").max(20), subjectId: optionalId, universityId: optionalId })
      : type.data === "university"
        ? z.object({ name, shortName: z.string().trim().max(20), location: z.string().trim().max(80) })
        : type.data === "subject" ? z.object({ name, departmentId: optionalId }) : z.object({ name }),
    form,
  );
  if (error) return error;
  const label = "title" in data ? data.title : (data as { name: string }).name;
  const values = type.data === "course" ? data : { ...data, slug: slugify(label) };
  if ("slug" in values && !values.slug) return { error: "Use a name with letters or numbers." };

  const table = TAXONOMY[type.data];
  try {
    // Each branch writes values validated for exactly that table.
    if (id) await db.update(table).set(values as never).where(eq(table.id, id));
    else await db.insert(table).values(values as never);
  } catch (err) {
    if (isUniqueViolation(err)) return { error: "An entry with that name or code already exists." };
    throw err;
  }
  await log(me.id, `${type.data}.${id ? "update" : "create"}`, label);
  revalidatePath("/", "layout");
  return { ok: id ? "Changes saved." : "Added." };
}

export async function deleteTaxonomy(_: FormState, form: FormData): Promise<FormState> {
  const me = await admin();
  if (!me) return DENIED;
  const type = kind.safeParse(form.get("kind"));
  const id = Number(form.get("id"));
  if (!type.success || !id) return { error: "Unknown entry." };
  const table = TAXONOMY[type.data];
  await db.delete(table).where(eq(table.id, id));
  await log(me.id, `${type.data}.delete`, `#${id}`);
  revalidatePath("/", "layout");
  return { ok: "Deleted." };
}

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  const me = await admin();
  if (!me) return DENIED;
  const flag = z.preprocess((v) => v === "on", z.boolean());
  const { data, error } = parse(z.object({
    autoApprove: flag,
    allowRegistration: flag,
    downloadNeedsAccount: flag,
    requireLoginToDownload: flag,
    maxUploadMb: z.preprocess(Number, z.number().int().min(1).max(HARD_MAX_UPLOAD_MB, `At most ${HARD_MAX_UPLOAD_MB} MB`)),
    announcement: z.string().trim().max(200),
    contactEmail: z.string().trim().max(120).refine((v) => !v || z.email().safeParse(v).success, "Enter a valid email address"),
  }), form);
  if (error) return error;
  const rows = Object.entries(data).map(([key, value]) => ({ key, value: value as unknown }));
  await db.insert(settings).values(rows).onConflictDoUpdate({ target: settings.key, set: { value: sql`excluded.value` } });
  await log(me.id, "settings.update", "Platform settings");
  revalidatePath("/", "layout");
  return { ok: "Settings saved." };
}

/** A notification to every active member. */
export async function sendAnnouncement(_: FormState, form: FormData): Promise<FormState> {
  const me = await admin();
  if (!me) return DENIED;
  const { data, error } = parse(z.object({
    message: z.string().trim().min(3, "Write the message").max(400),
    // A page of this site, or a secure outside address.
    link: z.string().trim().max(300).refine((v) => !v || /^\/(?![\/\\])/.test(v) || (/^https:\/\//i.test(v) && z.url().safeParse(v).success), "Start with / or https://"),
  }), form);
  if (error) return error;
  if (!(await allow(`announce:${me.id}`, 10, 3600))) return { error: TOO_MANY };
  const count = await notifyEveryone(data.message, data.link || "/dashboard/notifications");
  await log(me.id, "announcement.send", `${count} members`, data.message);
  revalidatePath("/admin", "layout");
  return { ok: `Sent to ${count} members.` };
}

export async function deleteShare(_: FormState, form: FormData): Promise<FormState> {
  const me = await admin();
  if (!me) return DENIED;
  const slug = String(form.get("slug") ?? "");
  await db.delete(pads).where(eq(pads.slug, slug));
  await log(me.id, "unote.delete", slug);
  revalidatePath("/admin/unote");
  return { ok: "Page deleted." };
}
