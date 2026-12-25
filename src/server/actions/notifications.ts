"use server";

import { and, eq, inArray, lte } from "drizzle-orm";
import { after } from "next/server";
import { db, schema } from "@/db";
import type { Gone } from "@/lib/notifications";
import { getUser } from "../auth";
import { publish } from "../realtime";

const { notifications } = schema;

/** Marks what has been seen, and nothing that arrived after it. */
export async function markNotificationsRead(upTo: number) {
  const user = await getUser();
  if (!user || !Number.isInteger(upTo)) return;
  await db.update(notifications).set({ read: true })
    .where(and(eq(notifications.userId, user.id), eq(notifications.read, false), lte(notifications.id, upTo)));
  after(() => publish(user.id, { type: "read", upTo }));
}

/** Marks the one that was opened. */
export async function markNotificationRead(id: number) {
  const user = await getUser();
  if (!user || !Number.isInteger(id)) return;
  await db.update(notifications).set({ read: true }).where(and(eq(notifications.userId, user.id), eq(notifications.id, id)));
  after(() => publish(user.id, { type: "read-one", id }));
}

export async function deleteNotification(id: number) {
  const user = await getUser();
  if (!user || !Number.isInteger(id)) return false;
  await db.delete(notifications).where(and(eq(notifications.userId, user.id), eq(notifications.id, id)));
  after(() => publish(user.id, { type: "gone", what: { id } }));
  return true;
}

/** Clears what was on screen, and nothing that arrived after it. With `kinds`, only those. Returns what went. */
export async function deleteAllNotifications(upTo: number, kinds?: string[]): Promise<Gone | false> {
  const user = await getUser();
  if (!user || !Number.isInteger(upTo)) return false;
  if (kinds && !(Array.isArray(kinds) && kinds.length && kinds.every((k) => typeof k === "string"))) return false;
  const gone = await db.delete(notifications).where(and(eq(notifications.userId, user.id), lte(notifications.id, upTo), kinds && inArray(notifications.kind, kinds)))
    .returning({ id: notifications.id });
  const what: Gone = kinds ? { ids: gone.map((n) => n.id) } : { upTo };
  after(() => publish(user.id, { type: "gone", what }));
  return what;
}
