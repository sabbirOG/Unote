"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { HARD_MAX_UPLOAD_MB, type FormState } from "@/lib/constants";
import { slugify } from "@/lib/utils";
import { getUser } from "../auth";
import { randomId } from "../crypto";
import { notify, notifyEveryone, tellCommentRemoved } from "../notify";
import { tellFollowers } from "../follows";
import { tellPeople } from "../people";
import { closeLive, publish } from "../realtime";
import { allow, TOO_MANY } from "../rate-limit";
import { announce } from "../seo";
import { previewKey, storage } from "../storage";
import { isUniqueViolation, parse } from "./shared";

const { users, sessions, notes, reports, comments, adminActivities, settings, universities, departments, subjects, courses, categories, pads, problems } = schema;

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
    /** When the text on the moderator's screen was last changed. */
    seen: z.iso.datetime().optional(),
  }), form);
  if (error) return error;
  const [note] = await db.select().from(notes).where(eq(notes.id, data.id));
  if (!note) return { error: "That resource no longer exists." };

  if (data.op === "delete") {
    await db.delete(notes).where(eq(notes.id, note.id));
    await storage().remove(note.fileKey).catch((err) => console.error("Could not remove file", err));
    await storage().remove(previewKey(note.id)).catch((err) => console.error("Could not remove preview", err));
  } else if (data.op === "approve") {
    if (note.status === "approved") return { error: "This resource is already approved." };
    // Only what was read is approved, and only the press that changed something goes on to tell people.
    const [changed] = data.seen ? await db.update(notes).set({ status: "approved", rejectionReason: "" })
      .where(and(eq(notes.id, note.id), ne(notes.status, "approved"), sql`date_trunc('milliseconds', ${notes.updatedAt}) = ${data.seen}::timestamptz`)).returning({ id: notes.id }) : [];
    if (!changed) {
      revalidatePath("/admin", "layout");
      return { error: "This changed since you opened it. Look at it again, then approve." };
    }
    announce(note);
    await tellPeople(note, note.people);
    await tellFollowers(note);
  } else if (data.op === "reject") {
    if (data.reason.length < 3) return { error: "Give the uploader a short reason." };
    const [changed] = await db.update(notes).set({ status: "rejected", rejectionReason: data.reason, featured: false }).where(and(eq(notes.id, note.id), ne(notes.status, "rejected"))).returning({ id: notes.id });
    if (!changed) return { error: "This resource is already rejected." };
  } else {
    await db.update(notes).set({ featured: data.op === "feature" }).where(eq(notes.id, note.id));
  }
  await log(me.id, `resource.${data.op}`, note.title, data.reason);
  const news = {
    approve: [`Your upload “${note.title}” was approved.`, `/notes/${note.slug}`],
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
  if (data.op === "suspend") {
    await db.delete(sessions).where(eq(sessions.userId, data.id));
    closeLive(data.id);
  }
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
  // Closed first, so two administrators cannot both act on it and thank the reporter twice.
  const [report] = await db.update(reports)
    .set({ status: data.op === "dismiss" ? "dismissed" : "resolved", resolvedAt: new Date() })
    .where(and(eq(reports.id, data.id), eq(reports.status, "open"))).returning();
  if (!report) return { error: "That report was already handled." };
  // Removing a comment cascades to its reports, so the status update happens first.
  if (data.op === "remove-comment" && report.commentId) {
    const [gone] = await db.delete(comments).where(eq(comments.id, report.commentId)).returning();
    if (gone && gone.userId !== me.id) await tellCommentRemoved(gone);
  }
  if (data.op === "remove-comment") after(() => publish(report.noteId, { type: "thread" }));
  if (data.op === "unpublish") {
    const [note] = await db.update(notes).set({ status: "rejected", rejectionReason: "Removed after a community report.", featured: false })
      .where(and(eq(notes.id, report.noteId), ne(notes.status, "rejected"))).returning({ ownerId: notes.ownerId, title: notes.title, slug: notes.slug });
    if (note && note.ownerId !== me.id) await notify(note.ownerId, `Your upload “${note.title}” was removed after a community report.`, `/notes/${note.slug}`, { kind: "rejected" });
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
  const table = TAXONOMY[type.data];
  const TAKEN: FormState = { error: "An entry with that name or code already exists." };
  // Addresses do not show every clash: a course may have no university, and other scripts have no letters for one.
  const same = "title" in data ? and(eq(courses.code, data.code), sql`${courses.universityId} is not distinct from ${data.universityId}`) : sql`lower(${(table as typeof subjects).name}) = lower(${label})`;
  const [other] = await db.select({ id: table.id }).from(table).where(and(same, id ? ne(table.id, id) : undefined)).limit(1);
  if (other) return TAKEN;
  try {
    // Each branch writes values validated for exactly that table. An entry keeps its address when renamed.
    if (id) await db.update(table).set(data as never).where(eq(table.id, id));
    else if (type.data === "course") await db.insert(table).values(data as never);
    else {
      const slug = slugify(label) || `${type.data}-${randomId(6)}`;
      const [made] = await db.insert(table).values({ ...data, slug } as never).onConflictDoNothing().returning({ id: table.id });
      // "Go++" shortens to the same address as "Go".
      if (!made) await db.insert(table).values({ ...data, slug: `${slug}-${randomId(4)}` } as never);
    }
  } catch (err) {
    if (isUniqueViolation(err)) return TAKEN;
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

/** Empties the list of problems once they were looked at. */
export async function clearProblems(): Promise<FormState> {
  const me = await admin();
  if (!me) return DENIED;
  await db.delete(problems);
  await log(me.id, "problems.clear", "Problems");
  revalidatePath("/admin");
  return { ok: "List cleared." };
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
