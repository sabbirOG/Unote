import { db, schema } from "@/db";

/** Tells a member something happened. A failure here must never break the action that caused it. */
export async function notify(userId: string, message: string, link: string) {
  try {
    await db.insert(schema.notifications).values({ userId, message: message.slice(0, 400), link });
  } catch (err) {
    console.error("[notify] not saved", err);
  }
}
