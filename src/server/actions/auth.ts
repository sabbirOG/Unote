"use server";

import { and, eq, gt, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { RESERVED_USERNAMES, type FormState } from "@/lib/constants";
import { appUrl, safeNext } from "@/lib/utils";
import { createSession, destroySession, getUser } from "../auth";
import { hashPassword, newToken, sha256, verifyPassword } from "../crypto";
import { mailReady, sendMail } from "../mail";
import { sendVerification } from "../verify";
import { allow, clientIp, TOO_MANY } from "../rate-limit";
import { getSettings } from "../settings";
import { notify } from "../notify";
import { logUser } from "../activity";
import { universityExists } from "../universities";
import { BOT_CHECK_FAILED, passedBotCheck } from "../turnstile";
import { go, isUniqueViolation, parse } from "./shared";

const { users, profiles, sessions, passwordResets } = schema;

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address"));
const password = z.string().min(8, "Use at least 8 characters").max(128, "Use at most 128 characters")
  .regex(/[a-zA-Z]/, "Include at least one letter").regex(/\d/, "Include at least one number");

export async function register(_: FormState, form: FormData): Promise<FormState> {
  if (!(await getSettings()).allowRegistration) return { error: "New registrations are currently closed." };
  const { data, error } = parse(z.object({
    displayName: z.string().trim().min(2, "Enter your name").max(60),
    username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,24}$/, "3–24 letters, numbers or underscores")
      .refine((v) => !RESERVED_USERNAMES.includes(v), "That username is reserved"),
    email,
    password,
    // "none" is an explicit choice for people whose university is not listed.
    universityId: z.preprocess((v) => (v === "none" ? null : Number(v)), z.number().int().positive("Choose your university").nullable()),
    terms: z.literal("on", "Please accept the guidelines to continue"),
  }), form);
  if (error) return error;
  if (data.universityId && !(await universityExists(data.universityId))) return { error: "Choose your university from the list." };
  if (!(await allow(`register:${await clientIp()}`, 10, 3600))) return { error: TOO_MANY };
  if (!(await passedBotCheck(form, await clientIp()))) return { error: BOT_CHECK_FAILED };

  const passwordHash = await hashPassword(data.password);
  let userId: string;
  try {
    userId = await db.transaction(async (tx) => {
      const [user] = await tx.insert(users).values({ email: data.email, passwordHash, emailVerifiedAt: mailReady() ? null : new Date() }).returning({ id: users.id });
      await tx.insert(profiles).values({ userId: user.id, username: data.username, displayName: data.displayName, universityId: data.universityId });
      return user.id;
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { error: "That email or username is already taken." };
    throw err;
  }
  await createSession(userId);
  await logUser(userId, "account.register");
  await notify(userId, "Welcome to NotesforNotes. Find notes in the library, or upload your own.", "/notes");
  const next = safeNext(form.get("next"));
  if (!mailReady()) go(next, "welcome");
  await sendVerification(userId, data.email);
  redirect(`/verify-email?next=${encodeURIComponent(next)}`);
}

let dummyHash: Promise<string> | undefined;

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const { data, error } = parse(z.object({ email, password: z.string().min(1, "Enter your password").max(128) }), form);
  if (error) return error;
  const ip = await clientIp();
  if (!(await allow(`login:${ip}`, 30, 900)) || !(await allow(`login:${data.email}`, 8, 900))) return { error: TOO_MANY };
  if (!(await passedBotCheck(form, ip))) return { error: BOT_CHECK_FAILED };

  const [user] = await db.select().from(users).where(eq(users.email, data.email));
  // Verify against a dummy hash when the account is unknown so timing does not reveal it.
  const valid = await verifyPassword(data.password, user?.passwordHash ?? (await (dummyHash ??= hashPassword(newToken()))));
  if (!user || !valid) {
    if (user) await logUser(user.id, "auth.failed");
    return { error: "Incorrect email or password." };
  }
  if (user.status === "suspended") return { error: "This account has been suspended." };
  await createSession(user.id);
  await logUser(user.id, "auth.login");
  go(safeNext(form.get("next")), "signed-in");
  return null;
}

export async function logout() {
  const me = await getUser();
  await destroySession();
  if (me) await logUser(me.id, "auth.logout");
  redirect("/?notice=signed-out");
}

export async function requestReset(_: FormState, form: FormData): Promise<FormState> {
  const { data, error } = parse(z.object({ email }), form);
  if (error) return error;
  if (!(await allow(`reset:${await clientIp()}`, 10, 3600)) || !(await allow(`reset:${data.email}`, 3, 3600))) {
    return { error: TOO_MANY };
  }
  if (!(await passedBotCheck(form, await clientIp()))) return { error: BOT_CHECK_FAILED };
  const [user] = await db.select({ id: users.id }).from(users)
    .where(and(eq(users.email, data.email), eq(users.status, "active")));
  if (user) {
    const token = newToken();
    await db.delete(passwordResets).where(eq(passwordResets.userId, user.id));
    await db.insert(passwordResets).values({ tokenHash: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + 3600_000) });
    await sendMail(data.email, "Reset your NotesforNotes password",
      `Use this link within one hour to choose a new password:\n${appUrl()}/reset-password?token=${token}`);
    await logUser(user.id, "password.reset_requested");
  }
  return { ok: "If that email has an account, a reset link is on its way." };
}

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const { data, error } = parse(z.object({ token: z.string().min(10).max(200), password }), form);
  if (error) return error;
  if (!(await allow(`reset-use:${await clientIp()}`, 10, 3600))) return { error: TOO_MANY };
  const passwordHash = await hashPassword(data.password);
  const done = await db.transaction(async (tx) => {
    // Delete-returning makes the token single-use even under concurrent requests.
    const [row] = await tx.delete(passwordResets)
      .where(and(eq(passwordResets.tokenHash, sha256(data.token)), gt(passwordResets.expiresAt, new Date())))
      .returning();
    if (!row) return null;
    // The link reached them, which proves the address too.
    await tx.update(users).set({ passwordHash, emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())` }).where(eq(users.id, row.userId));
    await tx.delete(sessions).where(eq(sessions.userId, row.userId));
    return row.userId;
  });
  if (!done) return { error: "This reset link is invalid or has expired. Request a new one." };
  await logUser(done, "password.reset");
  await notify(done, "Your password was reset. If this was not you, reset it again now.", "/forgot-password");
  go("/login", "password-reset");
  return null;
}

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const me = await getUser();
  if (!me) return { error: "Please sign in again." };
  const { data, error } = parse(z.object({ current: z.string().min(1, "Enter your current password"), password }), form);
  if (error) return error;
  if (!(await allow(`password:${me.id}`, 8, 900))) return { error: TOO_MANY };
  const [user] = await db.select().from(users).where(eq(users.id, me.id));
  if (!(await verifyPassword(data.current, user.passwordHash))) {
    return { error: "Your current password is incorrect.", fields: { current: "Incorrect password" } };
  }
  await db.update(users).set({ passwordHash: await hashPassword(data.password) }).where(eq(users.id, me.id));
  await db.delete(sessions).where(eq(sessions.userId, me.id));
  await createSession(me.id);
  await logUser(me.id, "password.changed");
  await notify(me.id, "Your password was changed. If this was not you, reset it now.", "/forgot-password");
  return { ok: "Password updated. Other devices were signed out." };
}
