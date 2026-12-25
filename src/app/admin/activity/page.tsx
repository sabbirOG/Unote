import { desc, eq } from "drizzle-orm";
import { EmptyState, PageHeader } from "@/components/ui";
import { db, schema } from "@/db";
import { requireAdmin } from "@/server/auth";

const { adminActivities, profiles } = schema;

export default async function Activity() {
  await requireAdmin();
  const list = await db.select({ a: adminActivities, name: profiles.displayName }).from(adminActivities)
    .leftJoin(profiles, eq(profiles.userId, adminActivities.adminId)).orderBy(desc(adminActivities.createdAt)).limit(100);
  return (
    <>
      <PageHeader title="Activity log" description="The last 100 administrative actions." />
      <div className="mt-6">
        {!list.length ? <EmptyState title="No activity yet" /> : (
          <ul className="card divide-y divide-line">
            {list.map(({ a, name }) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm">
                <span className="min-w-0"><strong>{name ?? "Removed admin"}</strong> <code className="chip">{a.action}</code> {a.target}{a.detail && <span className="text-muted"> — {a.detail}</span>}</span>
                <time className="text-muted" dateTime={a.createdAt.toISOString()}>{a.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC</time>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
