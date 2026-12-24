import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { notifyMany } from "./notify";

const { follows, notifications, profiles, users } = schema;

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
  const link = `/notes/${note.slug}`;
  const [told] = await db.select({ id: notifications.id }).from(notifications).where(and(eq(notifications.link, link), eq(notifications.kind, "upload"))).limit(1);
  if (told) return;
  const [[owner], followers] = await Promise.all([
    db.select({ name: profiles.displayName }).from(profiles).where(eq(profiles.userId, note.ownerId)),
    db.select({ id: follows.followerId }).from(follows).innerJoin(users, eq(users.id, follows.followerId)).where(and(eq(follows.followingId, note.ownerId), eq(users.status, "active"))),
  ]);
  await notifyMany(followers.map((f) => f.id), `${owner.name} shared “${note.title}”.`, link, { kind: "upload", actor: owner.name });
}
