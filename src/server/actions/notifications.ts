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
