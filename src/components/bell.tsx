import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { LiveBell } from "./live-bell";
import { PushSync } from "./push-toggle";

const { notifications } = schema;

export async function Bell({ userId }: { userId: string }) {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.read, false)));
  return <><LiveBell key={userId} initial={n} /><PushSync userId={userId} /></>;
}
