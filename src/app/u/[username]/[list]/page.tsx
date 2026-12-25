import { and, desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FollowButton } from "@/components/follow-button";
import { Avatar, EmptyState } from "@/components/ui";
import { db, schema } from "@/db";
import { getUser } from "@/server/auth";
import { followingIds } from "@/server/follows";

const { follows, profiles, users, universities } = schema;
export const metadata: Metadata = { title: "People", robots: { index: false } };

/** Who follows a member, or whom they follow. */
export default async function PeoplePage({ params }: { params: Promise<{ username: string; list: string }> }) {
  const { username, list } = await params;
  if (list !== "followers" && list !== "following") notFound();
  const [person] = await db.select({ id: users.id, name: profiles.displayName, username: profiles.username, status: users.status }).from(profiles)
    .innerJoin(users, eq(users.id, profiles.userId)).where(eq(profiles.username, username.toLowerCase()));
  const me = await getUser();
  if (!person || (person.status !== "active" && me?.role !== "admin")) notFound();
  const [mine, theirs] = list === "followers" ? [follows.followingId, follows.followerId] : [follows.followerId, follows.followingId];
  const people = await db.select({ id: users.id, name: profiles.displayName, username: profiles.username, university: universities.name }).from(follows)
    .innerJoin(users, eq(users.id, theirs)).innerJoin(profiles, eq(profiles.userId, users.id)).leftJoin(universities, eq(universities.id, profiles.universityId))
    .where(and(eq(mine, person.id), eq(users.status, "active"))).orderBy(desc(follows.createdAt)).limit(200);
  const known = await followingIds(me?.id);
  return (
    <div className="container-page max-w-2xl py-8">
      <p className="text-sm"><Link href={`/u/${person.username}`} className="link">{person.name}</Link></p>
      <h1 className="mt-1 text-3xl font-semibold">{list === "followers" ? "Followers" : "Following"}</h1>
      <div className="mt-6">
        {!people.length ? <EmptyState title={list === "followers" ? "No followers yet" : "Not following anyone yet"} /> : (
          <ul className="card divide-y divide-line">
            {people.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                <Link href={`/u/${p.username}`} className="flex min-w-0 flex-1 items-center gap-3 hover:text-brand">
                  <Avatar name={p.name} />
                  <span className="min-w-0"><span className="block truncate font-semibold">{p.name}</span><span className="block truncate text-sm text-muted">@{p.username}{p.university && ` · ${p.university}`}</span></span>
                </Link>
                {p.id !== me?.id && <FollowButton username={p.username} name={p.name} following={known.has(p.id)} signedIn={Boolean(me)} small />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
