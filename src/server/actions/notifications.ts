"use server";

import { and, eq, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { getUser } from "../auth";
import { publish } from "../realtime";

const { notifications } = schema;

/** Marks what has been seen, and nothing that arrived after it. */
export async function markNotificationsRead(upTo: number) {
  const user = await getUser();
  if (!user || !Number.isInteger(upTo)) return;
  await db.update(notifications).set({ read: true })
    .where(and(eq(notifications.userId, user.id), eq(notifications.read, false), lte(notifications.id, upTo)));
  await publish(user.id, { type: "read", upTo });
}

/** Marks the one that was opened. */
export async function markNotificationRead(id: number) {
  const user = await getUser();
  if (!user || !Number.isInteger(id)) return;
  await db.update(notifications).set({ read: true }).where(and(eq(notifications.userId, user.id), eq(notifications.id, id)));
  await publish(user.id, { type: "read-one", id });
}

export async function deleteNotification(id: number) {
  const user = await getUser();
  if (!user || !Number.isInteger(id)) return false;
  await db.delete(notifications).where(and(eq(notifications.userId, user.id), eq(notifications.id, id)));
  await publish(user.id, { type: "gone", what: { id } });
  return true;
}

/** Clears what was on screen, and nothing that arrived after it. */
export async function deleteAllNotifications(upTo: number) {
  const user = await getUser();
  if (!user || !Number.isInteger(upTo)) return false;
  await db.delete(notifications).where(and(eq(notifications.userId, user.id), lte(notifications.id, upTo)));
  await publish(user.id, { type: "gone", what: { upTo } });
  return true;
}
