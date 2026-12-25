"use server";

import { and, eq, gt, isNull } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import type { FormState } from "@/lib/constants";
import { logUser } from "../activity";
import { getUser } from "../auth";
import { sha256 } from "../crypto";
import { allow, clientIp, TOO_MANY } from "../rate-limit";
import { publish } from "../realtime";
import { sendVerification } from "../verify";
import { go, isUniqueViolation } from "./shared";

const { users, emailVerifications, passwordResets } = schema;

/** Works in any browser, since the email is often opened on another device. */
export async function confirmEmail(_: FormState, form: FormData): Promise<FormState> {
  if (!(await allow(`verify-use:${await clientIp()}`, 30, 3600))) return { error: TOO_MANY };
  const done = await db.transaction(async (tx) => {
    const [row] = await tx.delete(emailVerifications)
      .where(and(eq(emailVerifications.tokenHash, sha256(String(form.get("token") ?? ""))), gt(emailVerifications.expiresAt, new Date()))).returning();
    if (!row) return null;
    // The address may have been changed since the link was sent.
    const [user] = await tx.update(users).set({ emailVerifiedAt: new Date() }).where(and(eq(users.id, row.userId), eq(users.email, row.email))).returning({ id: users.id });
    return user?.id ?? null;
  });
  if (!done) return { error: "This link is invalid or has expired. Log in to get a new one." };
  await logUser(done, "email.verified");
  // Tabs still waiting, on any device, move on by themselves.
  after(() => publish(done, { type: "verified" }));
  go((await getUser())?.id === done ? "/dashboard" : "/login", "email-verified");
  return null;
}

export async function resendVerification(): Promise<FormState> {
  const me = await getUser();
  if (!me) return { error: "Your session has expired. Sign in again." };
  if (me.verified) return { ok: "Your email is already confirmed." };
  if (!(await allow(`verify-send:${me.id}`, 5, 3600))) return { error: TOO_MANY };
  await sendVerification(me.id, me.email);
  return { ok: "A new email is on its way. Check spam too." };
}

/** Corrects a mistyped address. Only possible until one has been confirmed. */
export async function correctEmail(_: FormState, form: FormData): Promise<FormState> {
  const me = await getUser();
  if (!me) return { error: "Your session has expired. Sign in again." };
  if (me.verified) return { error: "Your email is already confirmed." };
  const email = z.string().trim().toLowerCase().pipe(z.email()).safeParse(form.get("email"));
  if (!email.success) return { error: "Enter a valid email address." };
  if (!(await allow(`verify-send:${me.id}`, 5, 3600))) return { error: TOO_MANY };
  try {
    await db.transaction(async (tx) => {
      await tx.update(users).set({ email: email.data }).where(and(eq(users.id, me.id), isNull(users.emailVerifiedAt)));
      // Links sent to the old address prove nothing about the new one.
      await tx.delete(passwordResets).where(eq(passwordResets.userId, me.id));
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { error: "That email already has an account." };
    throw err;
  }
  await sendVerification(me.id, email.data);
  go("/verify-email", "email-sent");
  return null;
}
