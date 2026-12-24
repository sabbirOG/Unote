import { and, desc, eq, lt } from "drizzle-orm";
import { Bell } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui";
import { db, schema } from "@/db";
import { formatDate } from "@/lib/utils";
import { requireUser } from "@/server/auth";
import { NotificationList } from "./list";

const { notifications } = schema;

export default async function Notifications() {
  const user = await requireUser("/dashboard/notifications");
  await db.delete(notifications).where(and(eq(notifications.userId, user.id), lt(notifications.createdAt, new Date(Date.now() - 90 * 86_400_000))));
  const list = await db.select().from(notifications).where(eq(notifications.userId, user.id))
    .orderBy(desc(notifications.createdAt), desc(notifications.id)).limit(50);
  return (
    <>
      <PageHeader title="Notifications" description="Reviews of your uploads and comments on them." />
      <div className="mt-6">
        {list.length ? (
          <NotificationList key={list[0].id} items={list.map(({ id, message, link, read, createdAt }) => ({ id, message, link, read, date: formatDate(createdAt) }))} />
        ) : (
          <EmptyState icon={<Bell className="size-5" />} title="Nothing yet">You will hear here when an upload is reviewed or someone comments on it.</EmptyState>
        )}
      </div>
    </>
  );
}
