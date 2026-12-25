import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { sha256 } from "./crypto";

const { problems, rateLimits } = schema;
export const PROBLEM_DAYS = 30;
/** What a personal Gmail account may send in a day. */
export const MAIL_LIMIT = 500;

/** Writes down a server error, where administrators can see it. Never throws, as it runs when something already has. */
export async function recordProblem(place: string, error: unknown) {
  try {
    // The database lists the values of a failed query after its text. Those can be personal.
    const message = (error instanceof Error ? error.message : String(error)).split(/\nparams:/)[0].slice(0, 300);
    await db.insert(problems).values({ key: sha256(`${place} ${message}`), place, message })
      .onConflictDoUpdate({ target: problems.key, set: { count: sql`${problems.count} + 1`, lastAt: new Date() } });
  } catch (err) {
    console.error("[problems] not saved", err);
  }
}

export const oldProblems = () => db.delete(problems).where(lt(problems.lastAt, new Date(Date.now() - PROBLEM_DAYS * 86_400_000)));

/** Emails sent in the current day-long window. */
export async function mailsToday() {
  const [row] = await db.select({ count: rateLimits.count }).from(rateLimits).where(and(eq(rateLimits.key, "mail-day"), gt(rateLimits.resetAt, sql`now()`)));
  return row?.count ?? 0;
}
