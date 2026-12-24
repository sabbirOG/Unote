import { and, eq, sql } from "drizzle-orm";
import { Bell as Icon } from "lucide-react";
import Link from "next/link";
import { db, schema } from "@/db";

const { notifications } = schema;

export async function Bell({ userId }: { userId: string }) {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.read, false)));
  return (
    <Link href="/dashboard/notifications" className="btn btn-ghost btn-sm relative" aria-label={n ? `Notifications, ${n} unread` : "Notifications"}>
      <Icon className="size-4" />
      {n > 0 && <span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-marker px-1 text-[0.625rem] leading-4 font-bold text-ink">{n > 9 ? "9+" : n}</span>}
    </Link>
  );
}
