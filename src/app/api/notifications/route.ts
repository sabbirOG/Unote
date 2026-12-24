import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { getUser } from "@/server/auth";

const { notifications } = schema;

/** What a tab rereads after being away, so nothing sent meanwhile is missed. */
export async function GET() {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const [items, unread] = await Promise.all([
    db.select().from(notifications).where(eq(notifications.userId, user.id)).orderBy(desc(notifications.id)).limit(50),
    db.select({ id: notifications.id }).from(notifications)
      .where(and(eq(notifications.userId, user.id), eq(notifications.read, false))).orderBy(desc(notifications.id)).limit(100),
  ]);
  return NextResponse.json({
    items: items.map(({ id, message, link, read, createdAt }) => ({ id, message, link, read, createdAt: createdAt.toISOString() })),
    unread: unread.map((n) => n.id),
  }, { headers: { "Cache-Control": "private, no-store" } });
}
