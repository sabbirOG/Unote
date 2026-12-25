import { desc, eq, sql } from "drizzle-orm";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { ConfirmAction } from "@/components/confirm";
import { EmptyState, PageHeader } from "@/components/ui";
import { db, schema } from "@/db";
import { formatDate } from "@/lib/utils";
import { deleteShare } from "@/server/actions/admin";
import { requireAdmin } from "@/server/auth";

export default async function AdminUnote() {
  await requireAdmin();
  const list = await db.select({ slug: schema.pads.slug, updatedAt: schema.pads.updatedAt, content: sql<string>`left(${schema.pads.content}, 120)` }).from(schema.pads).where(eq(schema.pads.revoked, false)).orderBy(desc(schema.pads.updatedAt)).limit(100);
  return (
    <>
      <PageHeader title="Unote" description="Remove any that are abused. Pages with a PIN ask for it when opened." />
      <div className="mt-6">
        {!list.length ? <EmptyState title="No Unote pages yet" /> : (
          <ul className="card divide-y divide-line">
            {list.map((p) => (
              <li key={p.slug} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <Link href={`/unote/${p.slug}`} className="font-medium hover:text-brand">{p.slug}</Link>
                  <p className="truncate text-sm text-muted">{formatDate(p.updatedAt)} · {p.content || "Empty"}</p>
                </div>
                <ConfirmAction action={deleteShare} fields={{ slug: p.slug }} trigger={<Trash2 className="size-4" />} triggerLabel={`Delete ${p.slug}`}
                  title={`Delete ${p.slug}?`} description="The text is removed permanently." confirmLabel="Delete" />
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
