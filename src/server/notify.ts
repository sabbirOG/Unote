import { and, eq, gt, ne, sql } from "drizzle-orm";
import { after } from "next/server";
import { db, schema } from "@/db";
import { toNotice } from "@/lib/notifications";
import { push } from "./push";
import { publish } from "./realtime";

/** The same news about the same thing is not repeated within `days`, however often its cause is undone and redone or a title changes. */
export async function notifyOnce(userId: string, message: string, link: string, about: { kind?: string; actor?: string }, days = 365) {
  const { notifications } = schema;
  try {
    const [told] = await db.select({ id: notifications.id }).from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.kind, about.kind ?? "info"), eq(notifications.actor, about.actor ?? ""), eq(notifications.link, link),
        gt(notifications.createdAt, new Date(Date.now() - days * 86_400_000)))).limit(1);
    if (told) return;
  } catch (err) {
    return console.error("[notify] not checked", err);
  }
  await notify(userId, message, link, about);
}

/** Sends one message to every active member. Returns how many. */
export async function notifyEveryone(message: string, link: string) {
  const members = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.status, "active"))
    .orderBy(sql`${schema.users.lastLoginAt} desc nulls last`);
  await notifyMany(members.map((m) => m.id), message, link, { kind: "announcement" });
  return members.length;
}

/** The same message to several members, all or none. The first thousand hear at once; the rest find it on their next visit. */
export async function notifyMany(userIds: string[], message: string, link: string, about: { kind: string; actor?: string }) {
  const rows: Array<typeof schema.notifications.$inferSelect> = [];
  await db.transaction(async (tx) => {
    for (let i = 0; i < userIds.length; i += 500) {
      rows.push(...await tx.insert(schema.notifications).values(userIds.slice(i, i + 500).map((userId) => ({ userId, message: message.slice(0, 400), link, ...about }))).returning());
    }
  });
  after(async () => {
    for (let i = 0; i < Math.min(rows.length, 1000); i += 25) {
      await Promise.all(rows.slice(i, Math.min(i + 25, 1000)).map((row) => publish(row.userId, { type: "new", item: toNotice(row) })));
    }
    if (rows.length) await push(userIds, rows[0].message, link, `n${rows[0].id}`);
  });
}

/** Tells a member something happened. A failure here must never break the action that caused it. */
export async function notify(userId: string, message: string, link: string, about: { kind?: string; actor?: string } = {}) {
  try {
    const [row] = await db.insert(schema.notifications).values({ userId, message: message.slice(0, 400), link, ...about }).returning();
    // Sent after the response, so whoever caused it does not wait.
    after(() => Promise.all([publish(userId, { type: "new", item: toNotice(row) }), push([userId], row.message, link, `n${row.id}`)]));
  } catch (err) {
    console.error("[notify] not saved", err);
  }
}

/** Tells the administrators that something waits for them. Whoever already has the same news unread is not told again. */
export async function notifyAdmins(message: string, link: string, about: { kind?: string; actor?: string } = {}, except?: string) {
  const { notifications, users } = schema;
  try {
    const admins = await db.select({ id: users.id }).from(users).where(and(eq(users.role, "admin"), eq(users.status, "active"), except ? ne(users.id, except) : undefined));
    for (const { id } of admins) {
      const [waiting] = await db.select({ id: notifications.id }).from(notifications)
        .where(and(eq(notifications.userId, id), eq(notifications.read, false), eq(notifications.message, message.slice(0, 400)))).limit(1);
      if (!waiting) await notify(id, message, link, about);
    }
  } catch (err) {
    console.error("[notify] administrators not told", err);
  }
}

/** Tells whoever wrote it that a moderator took a comment down. */
export async function tellCommentRemoved(comment: { userId: string; noteId: string }) {
  const [note] = await db.select({ title: schema.notes.title, slug: schema.notes.slug }).from(schema.notes).where(eq(schema.notes.id, comment.noteId));
  if (note) await notify(comment.userId, `Your comment on “${note.title}” was removed by a moderator.`, `/notes/${note.slug}`, { kind: "warning" });
}
