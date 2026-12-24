import { and, eq, gt, sql } from "drizzle-orm";
import { after } from "next/server";
import { db, schema } from "@/db";
import { toNotice } from "@/lib/notifications";
import { publish } from "./realtime";

/** The same news is not repeated within `days`, however often the cause is undone and redone. */
export async function notifyOnce(userId: string, message: string, link: string, about: { kind?: string; actor?: string }, days = 365) {
  const { notifications } = schema;
  const [told] = await db.select({ id: notifications.id }).from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.message, message.slice(0, 400)), eq(notifications.link, link),
      gt(notifications.createdAt, new Date(Date.now() - days * 86_400_000)))).limit(1);
  if (!told) await notify(userId, message, link, about);
}

/** Sends one message to every active member. Returns how many. */
export async function notifyEveryone(message: string, link: string) {
  const members = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.status, "active"))
    .orderBy(sql`${schema.users.lastLoginAt} desc nulls last`);
  await notifyMany(members.map((m) => m.id), message, link, { kind: "announcement" });
  return members.length;
}

/** The same message to several members. The first thousand hear at once; the rest find it on their next visit. */
export async function notifyMany(userIds: string[], message: string, link: string, about: { kind: string; actor?: string }) {
  const rows: Array<typeof schema.notifications.$inferSelect> = [];
  for (let i = 0; i < userIds.length; i += 500) {
    rows.push(...await db.insert(schema.notifications).values(userIds.slice(i, i + 500).map((userId) => ({ userId, message, link, ...about }))).returning());
  }
  after(async () => {
    for (let i = 0; i < Math.min(rows.length, 1000); i += 25) {
      await Promise.all(rows.slice(i, Math.min(i + 25, 1000)).map((row) => publish(row.userId, { type: "new", item: toNotice(row) })));
    }
  });
}

/** Tells a member something happened. A failure here must never break the action that caused it. */
export async function notify(userId: string, message: string, link: string, about: { kind?: string; actor?: string } = {}) {
  try {
    const [row] = await db.insert(schema.notifications).values({ userId, message: message.slice(0, 400), link, ...about }).returning();
    // Sent after the response, so whoever caused it does not wait.
    after(() => publish(userId, { type: "new", item: toNotice(row) }));
  } catch (err) {
    console.error("[notify] not saved", err);
  }
}
