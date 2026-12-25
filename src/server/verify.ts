import { and, eq, gt } from "drizzle-orm";
import { after } from "next/server";
import { db, schema } from "@/db";
import type { FormState } from "@/lib/constants";
import { appUrl } from "@/lib/utils";
import { newToken, sha256 } from "./crypto";
import { sendMail } from "./mail";
import { allow } from "./rate-limit";

const { emailVerifications } = schema;
export const VERIFY_MINUTES = 15;
export const UNVERIFIED = "Confirm your email first. We sent you a link.";
export const UNVERIFIED_STATE: FormState = { error: UNVERIFIED };

/** Emails a link that proves the address is theirs. Earlier links stop working. */
export async function sendVerification(userId: string, email: string) {
  const token = newToken();
  await db.delete(emailVerifications).where(eq(emailVerifications.userId, userId));
  await db.insert(emailVerifications).values({ tokenHash: sha256(token), userId, email, expiresAt: new Date(Date.now() + VERIFY_MINUTES * 60_000) });
  // Sent after the response, so signing up does not wait for the mail server.
  after(() => sendMail(email, "Confirm your email for NotesforNotes", {
    intro: "Welcome to NotesforNotes. Confirm your email to start sharing notes.", button: "Click to verify",
    url: `${appUrl()}/verify-email?token=${token}`, outro: `This works for ${VERIFY_MINUTES} minutes. If you did not sign up, ignore this email.`,
  }));
}

/** For someone who comes back unconfirmed: a new email, unless the last one still works. */
export async function remindVerification(userId: string, email: string) {
  const [waiting] = await db.select({ userId: emailVerifications.userId }).from(emailVerifications)
    .where(and(eq(emailVerifications.userId, userId), eq(emailVerifications.email, email), gt(emailVerifications.expiresAt, new Date())));
  if (!waiting && (await allow(`verify-send:${userId}`, 5, 3600))) await sendVerification(userId, email);
}
