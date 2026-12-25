import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";

const { universities, profiles, notes, notebooks } = schema;

export async function universityExists(id: number) {
  const [row] = await db.select({ id: universities.id }).from(universities).where(eq(universities.id, id));
  return Boolean(row);
}

/** Records a member's university and files their earlier, unfiled work under it. */
export async function joinUniversity(userId: string, universityId: number) {
  // All or nothing: once the profile has a university, this is not run again.
  await db.transaction(async (tx) => {
    await tx.update(profiles).set({ universityId }).where(eq(profiles.userId, userId));
    await tx.update(notes).set({ universityId }).where(and(eq(notes.ownerId, userId), isNull(notes.universityId)));
    await tx.update(notebooks).set({ universityId }).where(and(eq(notebooks.ownerId, userId), isNull(notebooks.universityId)));
  });
}
