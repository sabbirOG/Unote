import { lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { storage } from "./storage";
import { oldProblems } from "./problems";
import { NOTICE_DAYS, USER_LOG_DAYS } from "@/lib/constants";

const { emailVerifications, notifications, passwordResets, pinResets, rateLimits, sessions, userActivities } = schema;
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

/** Removes files that were uploaded more than a day ago and never published. Published ones are kept elsewhere. */
export async function removeAbandoned() {
  for (const key of await storage().abandoned(daysAgo(1))) await storage().remove(key);
}

/** Removes database rows that have run out. Nothing else does, and the free database is small. */
export async function tidy() {
  const now = new Date();
  await db.delete(sessions).where(lt(sessions.expiresAt, now));
  await db.delete(passwordResets).where(lt(passwordResets.expiresAt, now));
  await db.delete(emailVerifications).where(lt(emailVerifications.expiresAt, now));
  await db.delete(pinResets).where(lt(pinResets.expiresAt, now));
  await db.delete(rateLimits).where(lt(rateLimits.resetAt, now));
  await db.delete(userActivities).where(lt(userActivities.createdAt, daysAgo(USER_LOG_DAYS)));
  await db.delete(notifications).where(lt(notifications.createdAt, daysAgo(NOTICE_DAYS)));
  await oldProblems();
}
