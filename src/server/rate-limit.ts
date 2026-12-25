import { and, eq, gt, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db, schema } from "@/db";

const { rateLimits } = schema;

export async function clientIp() {
  const h = await headers();
  return h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";
}

/** Fixed-window limiter stored in the database so it holds across server instances. */
export async function allow(key: string, limit: number, windowSeconds: number, amount = 1) {
  const reset = sql`now() + make_interval(secs => ${windowSeconds})`;
  const [row] = await db
    .insert(rateLimits)
    .values({ key, count: amount, resetAt: reset })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${rateLimits.resetAt} < now() then ${amount}::int else least(${rateLimits.count}::bigint + ${amount}::int, 2000000000)::int end`,
        resetAt: sql`case when ${rateLimits.resetAt} < now() then ${reset} else ${rateLimits.resetAt} end`,
      },
    })
    .returning({ count: rateLimits.count });
  return row.count <= limit;
}

/** Starts a count afresh. */
export const forget = (key: string) => db.delete(rateLimits).where(eq(rateLimits.key, key));

/** Whether something was counted under this key and its time has not run out. */
export async function isSet(key: string) {
  const [row] = await db.select({ key: rateLimits.key }).from(rateLimits).where(and(eq(rateLimits.key, key), gt(rateLimits.resetAt, sql`now()`)));
  return Boolean(row);
}

export const TOO_MANY = "Too many attempts. Please wait a few minutes and try again.";
