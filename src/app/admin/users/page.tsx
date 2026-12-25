import { desc, eq, ilike, or, sql } from "drizzle-orm";
import Link from "next/link";
import { AdminSearch } from "@/components/admin-search";
import { ActionForm, Submit } from "@/components/form";
import { Avatar, EmptyState, PageHeader, Pagination, StatusBadge } from "@/components/ui";
import { db, schema } from "@/db";
import { formatDate, plural } from "@/lib/utils";
import { manageUser } from "@/server/actions/admin";
import { requireAdmin } from "@/server/auth";

const { users, profiles, notes } = schema;
const SIZE = 20;

export default async function AdminUsers({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const me = await requireAdmin();
  const params = await searchParams;
  const q = params.q?.trim();
  const like = q ? `%${q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const where = like ? or(ilike(users.email, like), ilike(profiles.displayName, like), ilike(profiles.username, like)) : undefined;
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(users).innerJoin(profiles, eq(profiles.userId, users.id)).where(where);
  const pages = Math.max(1, Math.ceil(n / SIZE));
  const page = Math.min(Math.max(1, Number(params.page) || 1), pages);
  const list = await db
    .select({ id: users.id, email: users.email, verified: sql<boolean>`${users.emailVerifiedAt} is not null`, role: users.role, status: users.status, joined: users.createdAt, name: profiles.displayName, username: profiles.username,
      uploads: sql<number>`(select count(*)::int from ${notes} where ${notes.ownerId} = "users"."id")` })
    .from(users).innerJoin(profiles, eq(profiles.userId, users.id)).where(where)
    .orderBy(desc(users.createdAt)).limit(SIZE).offset((page - 1) * SIZE);

  return (
    <>
      <PageHeader title="Users" description={plural(n, "account")} />
      <div className="mt-4"><AdminSearch action="/admin/users" q={q} placeholder="Search name, username or email" /></div>
      <div className="mt-4">
        {!list.length ? <EmptyState title="No users found" /> : (
          <ul className="card divide-y divide-line">
            {list.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-3 p-4">
                <Avatar name={u.name} />
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-semibold"><Link href={`/u/${u.username}`} className="hover:text-brand">{u.name}</Link> <span className="font-normal text-muted">@{u.username}</span></p>
                  <p className="truncate text-sm text-muted">{u.email}{!u.verified && " (not confirmed)"} · joined {formatDate(u.joined)} · {plural(u.uploads, "upload")}</p>
                </div>
                {u.role === "admin" && <span className="chip bg-brand-soft text-brand">Admin</span>}
                <StatusBadge status={u.status} />
                {u.id === me.id ? <span className="text-sm text-muted">This is you</span> : (
                  <ActionForm action={manageUser} className="flex gap-2" toastErrors>
                    <input type="hidden" name="id" value={u.id} />
                    <Submit name="op" value={u.role === "admin" ? "demote" : "promote"} className="btn btn-secondary btn-sm">{u.role === "admin" ? "Remove admin" : "Make admin"}</Submit>
                    <Submit name="op" value={u.status === "active" ? "suspend" : "activate"} className={u.status === "active" ? "btn btn-danger btn-sm" : "btn btn-secondary btn-sm"}>
                      {u.status === "active" ? "Suspend" : "Reactivate"}
                    </Submit>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
        <Pagination page={page} pages={pages} href={(p) => `/admin/users?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`} />
      </div>
    </>
  );
}
