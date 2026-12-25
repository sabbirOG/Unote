import { and, eq, gt, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db, schema } from "@/db";
import { newToken, sha256 } from "./crypto";

const COOKIE = "unote_session";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;
const { users, profiles, sessions } = schema;

export async function createSession(userId: string) {
  const token = newToken();
  const expiresAt = new Date(Date.now() + TTL_MS);
  const id = sha256(token);
  await db.insert(sessions).values({ id, userId, expiresAt });
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId));
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
  return id;
}

/** The stored form of this browser's session. It may have ended: getUser says whether it holds. */
export async function sessionId() {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? sha256(token) : null;
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.id, sha256(token)));
  jar.delete(COOKIE);
}

export const getUser = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      role: users.role,
      createdAt: users.createdAt,
      verified: sql<boolean>`${users.emailVerifiedAt} is not null`,
      username: profiles.username,
      displayName: profiles.displayName,
      bio: profiles.bio,
      universityId: profiles.universityId,
      departmentId: profiles.departmentId,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .where(and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, new Date()), eq(users.status, "active")));
  return row ?? null;
});

export type SessionUser = NonNullable<Awaited<ReturnType<typeof getUser>>>;

/** Logging in leads back to `next`, or else to the address that was opened, which proxy.ts passes on. */
export async function requireUser(next?: string) {
  const user = await getUser();
  if (user) return user;
  const back = next ?? (await headers()).get("x-address");
  redirect(back ? `/login?next=${encodeURIComponent(back)}` : "/login");
}

/** For pages where something is published, which needs a confirmed email. */
export async function requireVerified(next: string) {
  const user = await requireUser(next);
  if (!user.verified) redirect(`/verify-email?next=${encodeURIComponent(next)}`);
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/dashboard?notice=forbidden");
  return user;
}
