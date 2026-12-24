"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { getUser } from "../auth";

const { notifications } = schema;

export async function markNotificationsRead() {
  const user = await getUser();
  if (!user) return;
  await db.update(notifications).set({ read: true }).where(and(eq(notifications.userId, user.id), eq(notifications.read, false)));
  revalidatePath("/", "layout");
}
