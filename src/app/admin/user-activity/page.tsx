import { and, desc, eq, ilike, lt, or, sql } from "drizzle-orm";
import { Search } from "lucide-react";
import Link from "next/link";
import { EmptyState, PageHeader, Pagination } from "@/components/ui";
import { db, schema } from "@/db";
import { USER_ACTIONS, USER_LOG_DAYS, type UserAction } from "@/lib/constants";
import { plural, param } from "@/lib/utils";
import { requireAdmin } from "@/server/auth";

const { userActivities, users, profiles } = schema;
const SIZE = 50;

export default async function UserActivity({ searchParams }: { searchParams: Promise<{ q?: string; type?: string; page?: string }> }) {
  await requireAdmin();
  await db.delete(userActivities).where(lt(userActivities.createdAt, new Date(Date.now() - USER_LOG_DAYS * 86_400_000)));

  const params = await searchParams;
  const q = param(params.q);
  const type = Object.hasOwn(USER_ACTIONS, param(params.type)) ? param(params.type) : "";
  const like = q ? `%${q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const where = and(
    type ? eq(userActivities.action, type) : undefined,
    like ? or(ilike(users.email, like), ilike(profiles.displayName, like), ilike(profiles.username, like)) : undefined,
  );

  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(userActivities)
    .leftJoin(users, eq(users.id, userActivities.userId)).leftJoin(profiles, eq(profiles.userId, userActivities.userId)).where(where);
  const pages = Math.max(1, Math.ceil(n / SIZE));
  const page = Math.min(Math.max(1, Number(params.page) || 1), pages);
  const list = await db.select({ a: userActivities, email: users.email, name: profiles.displayName }).from(userActivities)
    .leftJoin(users, eq(users.id, userActivities.userId)).leftJoin(profiles, eq(profiles.userId, userActivities.userId)).where(where)
    .orderBy(desc(userActivities.createdAt), desc(userActivities.id)).limit(SIZE).offset((page - 1) * SIZE);

  return (
    <>
      <PageHeader title="User activity" description={`${plural(n, "entry", "entries")} from the last ${USER_LOG_DAYS} days`} />
      <form action="/admin/user-activity" role="search" className="mt-4 flex flex-wrap gap-2">
        <input type="search" name="q" defaultValue={q} className="field max-w-xs" placeholder="Search name, username or email" aria-label="Search name, username or email" />
        <select name="type" defaultValue={type} className="field w-auto" aria-label="Type of action">
          <option value="">All actions</option>
          {Object.entries(USER_ACTIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <button className="btn btn-secondary" aria-label="Search"><Search className="size-4" /></button>
        {(q || type) && <Link href="/admin/user-activity" className="btn btn-secondary">Clear</Link>}
      </form>
      <div className="mt-4">
        {!list.length ? <EmptyState title="No activity found" /> : (
          <ul className="card divide-y divide-line">
            {list.map(({ a, email, name }) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm">
                <span className="min-w-0 break-words">
                  <strong>{name ?? "Removed user"}</strong> {email && <span className="text-muted">{email}</span>}{" "}
                  <span className="chip">{USER_ACTIONS[a.action as UserAction] ?? a.action}</span> {a.detail}
                </span>
                <time className="text-muted" dateTime={a.createdAt.toISOString()}>{a.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC</time>
              </li>
            ))}
          </ul>
        )}
        <Pagination page={page} pages={pages} href={(p) => `/admin/user-activity?${new URLSearchParams({ ...(q ? { q } : {}), ...(type ? { type } : {}), page: String(p) })}`} />
      </div>
    </>
  );
}
