import { after } from "next/server";
import { db, schema } from "@/db";
import { publish } from "./realtime";

/** Tells a member something happened. A failure here must never break the action that caused it. */
export async function notify(userId: string, message: string, link: string) {
  try {
    const [row] = await db.insert(schema.notifications).values({ userId, message: message.slice(0, 400), link }).returning();
    // Sent after the response, so whoever caused it does not wait.
    after(() => publish(userId, { type: "new", item: { id: row.id, message: row.message, link: row.link, read: false, createdAt: row.createdAt.toISOString() } }));
  } catch (err) {
    console.error("[notify] not saved", err);
  }
}
