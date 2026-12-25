import { and, desc, eq, lt } from "drizzle-orm";
import { PushToggle } from "@/components/push-toggle";
import { PageHeader } from "@/components/ui";
import { db, schema } from "@/db";
import { toNotice } from "@/lib/notifications";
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
      <PageHeader title="Notifications" description="What people say about your work, and news from the site." />
      <PushToggle userId={user.id} />
      <div className="mt-6">
        <NotificationList initial={list.map(toNotice)} />
      </div>
    </>
  );
}
