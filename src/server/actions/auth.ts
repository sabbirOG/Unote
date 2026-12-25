"use server";

import { and, eq, gt, ne, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { RESERVED_USERNAMES, type FormState } from "@/lib/constants";
import { appUrl, safeNext } from "@/lib/utils";
import { createSession, destroySession, getUser, sessionId } from "../auth";
import { hashPassword, newToken, sha256, verifyPassword } from "../crypto";
import { claimDevice, deviceHash } from "../device";
import { mailReady, sendMail } from "../mail";
import { remindVerification, sendVerification, VERIFY_MINUTES } from "../verify";
import { allow, clientIp, forget, isSet, TOO_MANY } from "../rate-limit";
import { getSettings } from "../settings";
import { notify } from "../notify";
import { closeLive } from "../realtime";
import { logUser } from "../activity";
import { universityExists } from "../universities";
import { BOT_CHECK_FAILED, passedBotCheck } from "../turnstile";
import { go, isUniqueViolation, parse } from "./shared";

const { users, profiles, sessions, passwordResets, pushSubscriptions } = schema;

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
  // A whole class shares one address. The daily limit keeps one place from using up the day's emails.
  const ip = await clientIp();
  if (!(await allow(`register:${ip}`, 100, 3600)) || !(await allow(`register-day:${ip}`, 250, 86_400))) return { error: TOO_MANY };
  if (!(await passedBotCheck(form, ip))) return { error: BOT_CHECK_FAILED };

  const passwordHash = await hashPassword(data.password);
  let userId: string;
  try {
    userId = await db.transaction(async (tx) => {
      const [user] = await tx.insert(users).values({ email: data.email, passwordHash, emailVerifiedAt: mailReady() ? null : new Date() }).returning({ id: users.id });
      await tx.insert(profiles).values({ userId: user.id, username: data.username, displayName: data.displayName, universityId: data.universityId });
      return user.id;
    });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    // The database names only the first clash, so both are looked up.
    const [[sameEmail], [sameName]] = await Promise.all([
      db.select().from(users).where(eq(users.email, data.email)),
      db.select({ id: profiles.userId }).from(profiles).where(eq(profiles.username, data.username)),
    ]);
    // They signed up before but never confirmed the email.
    if (sameEmail && !sameEmail.emailVerifiedAt && sameEmail.status === "active" && mailReady()) {
      if (await verifyPassword(data.password, sameEmail.passwordHash)) {
        await createSession(sameEmail.id);
        await remindVerification(sameEmail.id, data.email);
        redirect(`/verify-email?next=${encodeURIComponent(safeNext(form.get("next")))}`);
      }
      // Another password: perhaps forgotten, perhaps someone else used their address. Choosing a new one from
      // the inbox settles both, and confirming alone would leave the account open to whoever made it.
      if (!(await allow(`verify-send:${sameEmail.id}`, 5, 3600))) return { error: TOO_MANY };
      await sendPasswordLink(sameEmail.id, data.email, VERIFY_MINUTES, "Finish signing up for NotesforNotes",
        "You signed up before but did not confirm your email. Choose a password to confirm it and finish.");
      const message = `This email signed up before but was not confirmed. We sent an email to finish. It works for ${VERIFY_MINUTES} minutes.`;
      return { error: message, fields: { email: "Check this inbox to finish signing up." } };
    }
    const fields = {
      ...(sameEmail && { email: "This email already has an account. Log in instead." }),
      ...(sameName && { username: "This username is taken. Choose another." }),
    };
    return { error: sameEmail && sameName ? "That email and that username are both taken." : sameEmail ? "That email is already taken." : "That username is already taken.", fields };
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
const KNOWN_DAYS = 90;

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const { data, error } = parse(z.object({ email, password: z.string().min(1, "Enter your password").max(128) }), form);
  if (error) return error;
  const ip = await clientIp();
  // High enough for a class on one network; each account has its own, lower limits below.
  if (!(await allow(`login:${ip}`, 200, 900))) return { error: TOO_MANY };
  if (!(await passedBotCheck(form, ip))) return { error: BOT_CHECK_FAILED };
  // Wrong passwords are counted for each network, so a stranger's do not lock the member out. The limit across
  // all networks stops guessing from many places, and does not apply on a device the member has logged in on before.
  const here = `login:${data.email}:${ip}`, device = await deviceHash();
  const known = (hash: string) => `login-known:${data.email}:${hash}`;
  // Such a device has its own count, which nobody else on the network can use up.
  const trusted = device && await isSet(known(device)) ? `${known(device)}:tries` : null;
  if (!(await allow(trusted ?? here, 8, 900))) return { error: TOO_MANY };
  if (!trusted && !(await allow(`login:${data.email}`, 50, 900))) return { error: TOO_MANY };

  const [user] = await db.select().from(users).where(eq(users.email, data.email));
  // Verify against a dummy hash when the account is unknown so timing does not reveal it.
  const valid = await verifyPassword(data.password, user?.passwordHash ?? (await (dummyHash ??= hashPassword(newToken()))));
  if (!user || !valid) {
    if (user) await logUser(user.id, "auth.failed");
    return { error: "Incorrect email or password." };
  }
  if (user.status === "suspended") return { error: "This account has been suspended." };
  await forget(trusted ?? here);
  const mine = known(await claimDevice());
  await forget(mine);
  await allow(mine, 1, KNOWN_DAYS * 86_400);
  await createSession(user.id);
  await logUser(user.id, "auth.login");
  if (!user.emailVerifiedAt) {
    await remindVerification(user.id, user.email);
    redirect(`/verify-email?next=${encodeURIComponent(safeNext(form.get("next")))}`);
  }
  go(safeNext(form.get("next")), "signed-in");
  return null;
}

export async function logout() {
  const me = await getUser();
  await destroySession();
  if (me) {
    closeLive(me.id);
    await logUser(me.id, "auth.logout");
  }
  redirect("/?notice=signed-out");
}

/** Emails a link for choosing a password. Using it proves the address is theirs as well. */
async function sendPasswordLink(userId: string, to: string, minutes: number, subject: string, intro: string) {
  const token = newToken();
  await db.delete(passwordResets).where(eq(passwordResets.userId, userId));
  await db.insert(passwordResets).values({ tokenHash: sha256(token), userId, email: to, expiresAt: new Date(Date.now() + minutes * 60_000) });
  await sendMail(to, subject, {
    intro, button: "Choose a new password", url: `${appUrl()}/reset-password?token=${token}`,
    outro: `This works for ${minutes === 60 ? "one hour" : `${minutes} minutes`}. If you did not ask for it, ignore this email. Nothing changes.`,
  });
}

export async function requestReset(_: FormState, form: FormData): Promise<FormState> {
  const { data, error } = parse(z.object({ email }), form);
  if (error) return error;
  const ip = await clientIp();
  if (!(await allow(`reset:${ip}`, 10, 3600))) return { error: TOO_MANY };
  if (!(await passedBotCheck(form, ip))) return { error: BOT_CHECK_FAILED };
  if (!(await allow(`reset:${data.email}:${ip}`, 3, 3600)) || !(await allow(`reset:${data.email}`, 10, 3600))) return { error: TOO_MANY };
  const [user] = await db.select({ id: users.id }).from(users)
    .where(and(eq(users.email, data.email), eq(users.status, "active")));
  // After the response, so how long the answer takes does not say whether there is an account.
  if (user) after(async () => {
    await sendPasswordLink(user.id, data.email, 60, "Reset your NotesforNotes password", "Someone asked to reset the password of your account.");
    await logUser(user.id, "password.reset_requested");
  });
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
    // The link reached them, which proves the address too, but only the one it was sent to.
    const [user] = row.email ? await tx.update(users).set({ passwordHash, emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())` })
      .where(and(eq(users.id, row.userId), eq(users.email, row.email))).returning({ id: users.id }) : [];
    if (!user) return null;
    await tx.delete(sessions).where(eq(sessions.userId, row.userId));
    return row.userId;
  });
  if (!done) return { error: "This reset link is invalid or has expired. Request a new one." };
  closeLive(done);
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
  // This device stays signed in, and keeps its notifications if they were turned on.
  const before = await sessionId();
  const now = await createSession(me.id);
  if (before) await db.update(pushSubscriptions).set({ sessionId: now }).where(eq(pushSubscriptions.sessionId, before));
  await db.delete(sessions).where(and(eq(sessions.userId, me.id), ne(sessions.id, now)));
  closeLive(me.id);
  await logUser(me.id, "password.changed");
  await notify(me.id, "Your password was changed. If this was not you, reset it now.", "/forgot-password");
  return { ok: "Password updated. Other devices were signed out." };
}
