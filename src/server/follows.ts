import { and, eq, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { notifyMany } from "./notify";

const { follows, notes, profiles, users } = schema;

export async function followingIds(userId: string | undefined) {
  if (!userId) return new Set<string>();
  const rows = await db.select({ id: follows.followingId }).from(follows).where(eq(follows.followerId, userId));
  return new Set(rows.map((r) => r.id));
}

/** Suspended members are not counted, as their profiles are hidden. */
export async function followCounts(userId: string) {
  const n = sql<number>`count(*)::int`;
  const [[followers], [following]] = await Promise.all([
    db.select({ n }).from(follows).innerJoin(users, eq(users.id, follows.followerId)).where(and(eq(follows.followingId, userId), eq(users.status, "active"))),
    db.select({ n }).from(follows).innerJoin(users, eq(users.id, follows.followingId)).where(and(eq(follows.followerId, userId), eq(users.status, "active"))),
  ]);
  return { followers: followers.n, following: following.n };
}

/** Tells followers about a resource the first time it goes public, not after each edit and review. */
export async function tellFollowers(note: { title: string; slug: string; ownerId: string }) {
  try {
    // Marking it first means that only one of two approvals at the same moment goes on.
    const [first] = await db.update(notes).set({ announcedAt: new Date() }).where(and(eq(notes.slug, note.slug), isNull(notes.announcedAt))).returning({ id: notes.id });
    if (!first) return;
    const [[owner], followers] = await Promise.all([
      db.select({ name: profiles.displayName }).from(profiles).where(eq(profiles.userId, note.ownerId)),
      db.select({ id: follows.followerId }).from(follows).innerJoin(users, eq(users.id, follows.followerId)).where(and(eq(follows.followingId, note.ownerId), eq(users.status, "active"))),
    ]);
    await notifyMany(followers.map((f) => f.id), `${owner.name} shared “${note.title}”.`, `/notes/${note.slug}`, { kind: "upload", actor: owner.name });
  } catch (err) {
    console.error("[follows] followers not told", err);
  }
}
