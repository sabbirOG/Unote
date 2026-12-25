"use server";

import { and, eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { FILE_TYPES, type FormState } from "@/lib/constants";
import { downloadName, slugify } from "@/lib/utils";
import { logUser } from "../activity";
import { getUser } from "../auth";
import { randomId } from "../crypto";
import { inspectFile } from "../files";
import { tellFollowers } from "../follows";
import { resolvePeople, tellPeople } from "../people";
import { allow, TOO_MANY } from "../rate-limit";
import { announce } from "../seo";
import { getSettings } from "../settings";
import { UNVERIFIED_STATE } from "../verify";
import { previewKey, storage } from "../storage";
import { notify, notifyAdmins } from "../notify";
import { joinUniversity, universityExists } from "../universities";
import { go, parse } from "./shared";

const { notes, adminActivities, categories, courses, departments, subjects } = schema;

const optionalId = z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().positive().nullable());

const metadata = z.object({
  title: z.string().trim().min(5, "Use at least 5 characters").max(140),
  description: z.string().trim().min(20, "Describe the resource in at least 20 characters").max(3000),
  keywords: z.string().trim().max(200).default(""),
  courseCode: z.string().trim().toUpperCase().max(20).default(""),
  // "new" means the uploader is adding the subject named in newSubject.
  subjectId: z.preprocess((v) => (v === "new" ? v : Number(v)), z.union([z.literal("new"), z.number().int().positive()], "Choose a subject")),
  newSubject: z.string().trim().max(80).default("").transform((v) => v.replace(/\s+/g, " ")),
  categoryId: z.preprocess((v) => Number(v), z.number("Choose a category").int().positive("Choose a category")),
  departmentId: optionalId,
  universityId: optionalId,
  people: z.preprocess((v) => {
    try { return v ? JSON.parse(String(v)) : []; } catch { return null; }
  }, z.array(z.object({ name: z.string().trim().min(1).max(80), username: z.string().max(40).optional() }), "Check the references").max(10, "Name at most 10 people")),
  semester: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(1).max(12).nullable()),
});

/** Fills in department and course link from the chosen subject and course code. A new subject is not made yet. Null if a choice no longer exists. */
async function resolve<T extends z.infer<typeof metadata>>(data: T) {
  const [subject] = data.subjectId === "new"
    // Someone may have added the same name already, perhaps in other capitals.
    ? await db.select().from(subjects).where(sql`lower(${subjects.name}) = lower(${data.newSubject})`)
    : await db.select().from(subjects).where(eq(subjects.id, data.subjectId));
  if (!subject && (data.subjectId !== "new" || data.newSubject.length < 2)) return null;
  if (data.universityId && !(await universityExists(data.universityId))) return null;
  // An administrator may have removed one while the form was open.
  const [category] = await db.select({ id: categories.id }).from(categories).where(eq(categories.id, data.categoryId));
  const [department] = data.departmentId ? await db.select({ id: departments.id }).from(departments).where(eq(departments.id, data.departmentId)) : [true];
  if (!category || !department) return null;
  let courseId: number | null = null;
  if (data.courseCode && data.universityId) {
    const [course] = await db.select({ id: courses.id }).from(courses)
      .where(and(eq(courses.code, data.courseCode), eq(courses.universityId, data.universityId)));
    courseId = course?.id ?? null;
  }
  return { ...data, subjectId: subject?.id ?? null, courseId, departmentId: data.departmentId ?? subject?.departmentId ?? null };
}

/** Adds the uploader's subject, once everything else about the upload is accepted. Null when they have added too many. */
async function addSubject(userId: string, name: string, departmentId: number | null) {
  if (!(await allow(`subject:${userId}`, 10, 86_400))) return null;
  // Names in other scripts have no letters for an address, so they get a random one.
  const slug = slugify(name) || `subject-${randomId(6)}`;
  const [made] = await db.insert(subjects).values({ name, slug, departmentId }).onConflictDoNothing().returning({ id: subjects.id });
  if (made) return made.id;
  const [taken] = await db.select().from(subjects).where(eq(subjects.slug, slug));
  if (taken && taken.name.toLowerCase() === name.toLowerCase()) return taken.id;
  const [other] = await db.insert(subjects).values({ name, slug: `${slug}-${randomId(4)}`, departmentId }).returning({ id: subjects.id });
  return other.id;
}
const TOO_MANY_SUBJECTS = "You have added many subjects today. Choose one from the list.";
const WAITING = "New uploads are waiting for review.";
const GONE = "Something you chose is no longer listed. Check the subject, category, department and university.";
const STORAGE_DOWN: FormState = { error: "File storage is not answering. Your file is safe; try again in a moment." };
const notRemoved = (err: unknown) => console.error("Could not remove file", err);

export async function createNote(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };
  if (!user.verified) return UNVERIFIED_STATE;
  const { data, error } = parse(metadata.extend({
    fileKey: z.string("Attach a file").min(1, "Attach a file"),
    fileName: z.string().min(1).max(5000), // shortened by downloadName
    rights: z.literal("on", "Confirm that you may share this material"),
  }), form);
  if (error) return error;
  const ext = data.fileKey.split(".").pop() ?? "";
  // Without "incoming/" it came from a page opened before that was introduced.
  if (!data.fileKey.replace(/^incoming\//, "").startsWith(`${user.id}/`) || !(ext in FILE_TYPES)) return { error: "Invalid upload. Attach the file again." };
  if (!(await allow(`publish:${user.id}`, 20, 3600))) return { error: TOO_MANY };

  // Members' notes always belong to their own university; only administrators may file elsewhere.
  if (user.role !== "admin" && user.universityId) data.universityId = user.universityId;
  const values = await resolve(data);
  if (!values) return { error: GONE };

  const settings = await getSettings();
  let size: number | null;
  let bytes: Buffer | null = null;
  try {
    size = await storage().size(data.fileKey);
    if (size !== null && size <= settings.maxUploadMb * 1024 * 1024) bytes = await storage().read(data.fileKey);
  } catch (err) {
    console.error("[upload] storage did not answer", err);
    return STORAGE_DOWN;
  }
  if (size === null) return { error: "The upload did not finish. Attach the file again." };
  const check = bytes ? await inspectFile(bytes, ext) : null;
  if (!check?.ok) {
    await storage().remove(data.fileKey).catch(notRemoved);
    return { error: bytes ? "The file content does not match its type, or the file is damaged." : "The file is too large." };
  }

  const subjectId = values.subjectId ?? await addSubject(user.id, values.newSubject, values.departmentId);
  if (!subjectId) {
    await storage().remove(data.fileKey).catch(notRemoved);
    return { error: TOO_MANY_SUBJECTS };
  }
  const { rights: _rights, fileName, newSubject: _newSubject, ...rest } = values;
  // Store exactly the bytes that were inspected under a key no upload URL was ever issued for,
  // so the file cannot be swapped after validation or review.
  const fileKey = `${user.id}/${randomUUID()}.${ext}`;
  try {
    await storage().put(fileKey, bytes!, FILE_TYPES[ext].mime);
  } catch (err) {
    console.error("[upload] storage did not answer", err);
    return STORAGE_DOWN;
  }
  const approved = settings.autoApprove || user.role === "admin";
  const slug = `${slugify(data.title) || "resource"}-${randomId(6)}`;
  const people = await resolvePeople(data.people);
  await db.insert(notes).values({
    ...rest,
    people,
    subjectId,
    slug,
    ownerId: user.id,
    fileName: downloadName(fileName, ext),
    fileKey,
    fileExt: ext,
    fileSize: bytes!.length,
    pageCount: check.pageCount,
    status: approved ? "approved" : "pending",
  });
  // Only now, so that a failure above leaves it for another try.
  await storage().remove(data.fileKey).catch(notRemoved);
  if (!user.universityId && data.universityId && user.role !== "admin") await joinUniversity(user.id, data.universityId);
  await logUser(user.id, "resource.upload", data.title);
  if (approved) {
    announce({ slug, courseCode: data.courseCode });
    await tellPeople({ slug, title: data.title, ownerId: user.id }, people);
    await tellFollowers({ slug, title: data.title, ownerId: user.id });
  } else await notifyAdmins(WAITING, "/admin/resources", { kind: "upload" }, user.id);
  revalidatePath("/", "layout");
  go(`/notes/${slug}`, approved ? "published" : "submitted");
  return null;
}

export async function updateNote(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };
  if (!user.verified) return UNVERIFIED_STATE;
  const { data, error } = parse(metadata.extend({ id: z.uuid() }), form);
  if (error) return error;
  const [note] = await db.select().from(notes).where(eq(notes.id, data.id));
  if (!note || (note.ownerId !== user.id && user.role !== "admin")) return { error: "You cannot edit this resource." };
  if (user.role !== "admin") data.universityId = note.universityId ?? user.universityId ?? data.universityId;
  const values = await resolve(data);
  if (!values) return { error: GONE };

  // Owner edits go back through review unless auto-approval is on. A rejected resource is always
  // reviewed again, so editing cannot undo a moderator's decision, even one made while the form was open.
  // An administrator's edit leaves the decision and its reason as they are.
  const review = user.role === "admin" ? {} : {
    status: (await getSettings()).autoApprove ? sql`case when ${notes.status} = 'rejected' then 'pending' else ${notes.status} end` : "pending" as const,
    rejectionReason: "",
  };
  const subjectId = values.subjectId ?? await addSubject(user.id, values.newSubject, values.departmentId);
  if (!subjectId) return { error: TOO_MANY_SUBJECTS };
  const { id, newSubject: _newSubject, ...rest } = values;
  const people = await resolvePeople(data.people);
  const [saved] = await db.update(notes).set({ ...rest, people, subjectId, ...review, updatedAt: new Date() }).where(eq(notes.id, id)).returning({ status: notes.status });
  if (!saved) return { error: "This resource was deleted." };
  await logUser(user.id, "resource.edit", rest.title);
  // Only those newly named; the others already know.
  if (saved.status === "approved") {
    const before = new Set(note.people.map((p) => p.userId));
    await tellPeople({ slug: note.slug, title: rest.title, ownerId: note.ownerId }, people.filter((p) => !before.has(p.userId)));
  } else if (saved.status === "pending" && user.role !== "admin") await notifyAdmins(WAITING, "/admin/resources", { kind: "upload" }, user.id);
  revalidatePath("/", "layout");
  go(`/notes/${note.slug}`, saved.status === "pending" ? "resubmitted" : "saved");
  return null;
}

export async function deleteNote(_: FormState, form: FormData): Promise<FormState> {
  const user = await getUser();
  const id = z.uuid().safeParse(form.get("id"));
  if (!user || !id.success) return { error: "Please sign in again." };
  const [note] = await db.select().from(notes).where(eq(notes.id, id.data));
  if (!note || (note.ownerId !== user.id && user.role !== "admin")) return { error: "You cannot delete this resource." };
  await db.delete(notes).where(eq(notes.id, note.id));
  await storage().remove(note.fileKey).catch((err) => console.error("Could not remove file", err));
  await storage().remove(previewKey(note.id)).catch((err) => console.error("Could not remove preview", err));
  await logUser(user.id, "resource.delete", note.title);
  // An administrator removing someone else's is recorded and told, as from the admin pages.
  if (note.ownerId !== user.id) {
    await db.insert(adminActivities).values({ adminId: user.id, action: "resource.delete", target: note.title });
    await notify(note.ownerId, `Your upload “${note.title}” was removed by a moderator.`, "/dashboard/uploads", { kind: "rejected" });
  }
  revalidatePath("/", "layout");
  go("/dashboard/uploads", "deleted");
  return null;
}
