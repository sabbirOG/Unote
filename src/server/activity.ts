import { db, schema } from "@/db";
import type { UserAction } from "@/lib/constants";

/** Records what a member did. A failure here must never break the action itself. */
export async function logUser(userId: string, action: UserAction, detail = "") {
  try {
    await db.insert(schema.userActivities).values({ userId, action, detail: detail.slice(0, 200) });
  } catch (err) {
    console.error("[activity] not recorded", action, err);
  }
}
