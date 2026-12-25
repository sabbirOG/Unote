import { eq } from "drizzle-orm";
import { after } from "next/server";
import { db, schema } from "@/db";
import type { FormState } from "@/lib/constants";
import { appUrl } from "@/lib/utils";
import { newToken, sha256 } from "./crypto";
import { sendMail } from "./mail";

const { emailVerifications } = schema;
export const UNVERIFIED = "Confirm your email first. We sent you a link.";
export const UNVERIFIED_STATE: FormState = { error: UNVERIFIED };

/** Emails a link that proves the address is theirs. Earlier links stop working. */
export async function sendVerification(userId: string, email: string) {
  const token = newToken();
  await db.delete(emailVerifications).where(eq(emailVerifications.userId, userId));
  await db.insert(emailVerifications).values({ tokenHash: sha256(token), userId, email, expiresAt: new Date(Date.now() + 24 * 3600_000) });
  // Sent after the response, so signing up does not wait for the mail server.
  after(() => sendMail(email, "Confirm your email for NotesforNotes",
    `Welcome to NotesforNotes. Use this link within 24 hours to confirm your email:\n${appUrl()}/verify-email?token=${token}\n\nIf you did not sign up, ignore this email.`));
}
