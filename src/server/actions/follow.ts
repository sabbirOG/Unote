"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { getUser } from "../auth";
import { UNVERIFIED } from "../verify";
import { notifyOnce } from "../notify";
import { allow, TOO_MANY } from "../rate-limit";

const { follows, profiles, users } = schema;

export async function setFollow(username: string, on: boolean): Promise<{ ok: true } | { error: string }> {
  const me = await getUser();
  if (!me) return { error: "Sign in to do that." };
  if (on && !me.verified) return { error: UNVERIFIED };
  const [person] = await db.select({ id: users.id }).from(profiles).innerJoin(users, eq(users.id, profiles.userId))
    .where(and(eq(profiles.username, String(username)), eq(users.status, "active")));
  if (!person) return { error: "That member is no longer here." };
  if (person.id === me.id) return { error: "You cannot follow yourself." };
  if (!(await allow(`follow:${me.id}`, 60, 600))) return { error: TOO_MANY };
  if (on) {
    const [added] = await db.insert(follows).values({ followerId: me.id, followingId: person.id }).onConflictDoNothing().returning();
    if (added) await notifyOnce(person.id, `${me.displayName} started following you.`, `/u/${me.username}`, { kind: "follow", actor: me.displayName }, 30);
  } else await db.delete(follows).where(and(eq(follows.followerId, me.id), eq(follows.followingId, person.id)));
  revalidatePath("/u", "layout");
  return { ok: true };
}
