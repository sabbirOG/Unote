import { and, desc, eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FollowButton } from "@/components/follow-button";
import { NoteGrid } from "@/components/note-card";
import { Avatar, EmptyState, StatusBadge } from "@/components/ui";
import { db, schema } from "@/db";
import { pageMeta } from "@/lib/seo";
import { formatCount, formatDate } from "@/lib/utils";
import { getUser } from "@/server/auth";
import { followCounts, followingIds } from "@/server/follows";
import { selectCards } from "@/server/queries";

const { profiles, users, universities, departments, notes } = schema;
type Props = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  const [person] = await db.select({ name: profiles.displayName, university: universities.name, total: sql<number>`(select count(*)::int from ${notes} where ${notes.ownerId} = ${profiles.userId} and ${notes.status} = 'approved')` })
    .from(profiles).leftJoin(universities, eq(universities.id, profiles.universityId)).where(eq(profiles.username, username.toLowerCase()));
  if (!person) return { title: "Profile", robots: { index: false } };
  return pageMeta({
    title: `Notes by ${person.name} (@${username.toLowerCase()})`,
    description: `Study material shared by ${person.name}${person.university ? ` of ${person.university}` : ""} on NotesforNotes.`,
    path: `/u/${username.toLowerCase()}`,
    index: person.total > 0,
  });
}

export default async function ProfilePage({ params }: Props) {
  const [person] = await db
    .select({ id: users.id, name: profiles.displayName, username: profiles.username, bio: profiles.bio, joined: users.createdAt, university: universities.name, department: departments.name, status: users.status })
    .from(profiles)
    .innerJoin(users, eq(users.id, profiles.userId))
    .leftJoin(universities, eq(universities.id, profiles.universityId))
    .leftJoin(departments, eq(departments.id, profiles.departmentId))
    .where(eq(profiles.username, (await params).username.toLowerCase()));
  const me = await getUser();
  // Administrators still reach a suspended member from the lists they manage.
  if (!person || (person.status !== "active" && me?.role !== "admin")) notFound();

  const mine = and(eq(notes.ownerId, person.id), eq(notes.status, "approved"));
  const [followed, counts, list, [totals]] = await Promise.all([
    followingIds(me?.id),
    followCounts(person.id),
    selectCards().where(mine).orderBy(desc(notes.createdAt)).limit(60),
    db.select({
      resources: sql<number>`count(*)::int`,
      downloads: sql<number>`coalesce(sum(${notes.downloadCount}),0)::int`,
      likes: sql<number>`coalesce(sum(${notes.likeCount}),0)::int`,
    }).from(notes).where(mine),
  ]);

  return (
    <div className="container-page pt-6">
      <div className="panel flex flex-wrap items-center gap-6 p-6 sm:p-10">
        <Avatar name={person.name} className="size-20 text-xl" />
        <div className="min-w-0 flex-1 basis-28">
          <h1 className="text-4xl font-semibold">{person.name}</h1>
          {person.status !== "active" && <StatusBadge status={person.status} />}
          <p className="text-sm text-muted">@{person.username} · joined {formatDate(person.joined)}</p>
          {(person.university || person.department) && <p className="mt-1 text-sm">{[person.department, person.university].filter(Boolean).join(", ")}</p>}
          {person.bio && <p className="mt-2 max-w-xl text-muted">{person.bio}</p>}
        </div>
        {me?.id !== person.id && person.status === "active" && <FollowButton username={person.username} name={person.name} following={followed.has(person.id)} signedIn={Boolean(me)} />}
        <dl className="flex flex-wrap gap-x-8 gap-y-3 text-center">
          {([["Followers", counts.followers, "followers"], ["Following", counts.following, "following"]] as const).map(([l, v, to]) => (
            <div key={l} className="flex flex-col-reverse"><dt className="text-xs text-muted">{l}</dt><dd className="font-display text-2xl font-semibold"><Link href={`/u/${person.username}/${to}`} aria-label={`${l}: ${v}`} className="hover:text-brand hover:underline">{formatCount(v)}</Link></dd></div>
          ))}
          {([["Resources", totals.resources], ["Downloads", totals.downloads], ["Upvotes", totals.likes]] as const).map(([l, v]) => (
            <div key={l} className="flex flex-col-reverse"><dt className="text-xs text-muted">{l}</dt><dd className="font-display text-2xl font-semibold">{formatCount(v)}</dd></div>
          ))}
        </dl>
      </div>
      <h2 className="mt-10 mb-4 text-2xl font-semibold">Contributions</h2>
      {list.length ? <NoteGrid notes={list} className="2xl:grid-cols-4" /> : <EmptyState title="No published resources yet" />}
    </div>
  );
}
