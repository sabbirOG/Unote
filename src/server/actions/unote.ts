"use server";

import { and, eq, gt, isNotNull, or, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import type { FormState } from "@/lib/constants";
import { appUrl } from "@/lib/utils";
import { isPrivate, KEY_LENGTH, pinProblem, privateSlug, shortName } from "@/lib/unote";
import { hashPassword, newToken, randomId, sha256 } from "../crypto";
import { allow, clientIp, TOO_MANY } from "../rate-limit";
import { ownerHash } from "../unote-owner";
import { logUser } from "../activity";
import { getUser } from "../auth";
import { sendMail } from "../mail";
import { notify } from "../notify";
import { BOT_CHECK_FAILED, passedBotCheck } from "../turnstile";
import { forgetTries, makePinned, mayCreate, memberNamed, newOwner, remember, tryKey, tryPin } from "../unote-pin";

const { pads, pinResets, users } = schema;

/**
 * Moves a private page to a new address and closes the old one for good, so everyone who had the old
 * link loses access. Only the browser that made the page may do this.
 */
export async function revokeShare(slug: string): Promise<{ slug: string } | { error: string }> {
  const owner = await ownerHash();
  if (!owner || typeof slug !== "string" || !isPrivate(slug)) return { error: "Only the person who made this page can revoke access." };
  if (!(await allow(`unote-revoke:${await clientIp()}`, 30, 600))) return { error: "Too many tries. Wait a moment." };

  const next = privateSlug(slug, randomId(KEY_LENGTH));
  return (await move(slug, next, owner, { owner })) ? { slug: next } : { error: "Only the person who made this page can revoke access." };
}

/** False if the page is not theirs to move; "taken" if the new name is in use. */
function move(slug: string, next: string, owner: string, belongs: { owner: string | null; userId?: string | null; pin?: string }) {
  return db.transaction(async (tx) => {
    const [page] = await tx.select().from(pads).where(and(eq(pads.slug, slug), eq(pads.owner, owner), eq(pads.revoked, false))).for("update");
    if (!page) return false;
    const [made] = await tx.insert(pads).values({ slug: next, content: page.content, revision: 1, ...belongs }).onConflictDoNothing().returning({ slug: pads.slug });
    if (!made) return "taken" as const;
    // The old row stays, empty, so the old link cannot be written to again.
    await tx.update(pads).set({ content: "", writer: null, revoked: true, revision: sql`${pads.revision} + 1`, updatedAt: new Date() }).where(eq(pads.slug, slug));
    return true;
  });
}

/** Moves a private page from its long link to a short name with a PIN. The long link is closed. */
export async function shortenShare(slug: string, name: string, pin: string): Promise<{ slug: string } | { error: string }> {
  const owner = await ownerHash();
  if (!owner || typeof slug !== "string" || !isPrivate(slug)) return { error: "Only the person who made this page can change its link." };
  const next = shortName(String(name));
  if (next.length < 2) return { error: "Use at least 2 letters or numbers in the name." };
  const problem = pinProblem(String(pin));
  if (problem) return { error: problem };
  if (!(await allow(`unote-revoke:${await clientIp()}`, 30, 600))) return { error: "Too many tries. Wait a moment." };
  const [member, me] = await Promise.all([memberNamed(next), getUser()]);
  if (member && member !== me?.id) return { error: `“${next}” is a member's username, so only they can use it. Choose another name.` };
  const moved = await move(slug, next, owner, { ...(await newOwner()), pin: await hashPassword(pin) });
  if (moved === "taken") return { error: `The name “${next}” is already used. Choose another.` };
  return moved ? { slug: next } : { error: "Only the person who made this page can change its link." };
}

/** A new PIN. Everyone but the owner has to enter it, including people on the page now. */
export async function changePin(slug: string, pin: string): Promise<{ ok: true } | { error: string }> {
  const [owner, me] = await Promise.all([ownerHash(), getUser()]);
  if ((!owner && !me) || typeof slug !== "string") return { error: "Only the person who made this page can change its PIN." };
  const problem = pinProblem(String(pin));
  if (problem) return { error: problem };
  if (!(await allow(`unote-revoke:${await clientIp()}`, 30, 600))) return { error: "Too many tries. Wait a moment." };
  // The new revision wakes every open tab, which then finds itself locked out.
  const [done] = await db.update(pads).set({ pin: await hashPassword(pin), revision: sql`${pads.revision} + 1` })
    .where(and(eq(pads.slug, slug), isNotNull(pads.pin), or(owner ? eq(pads.owner, owner) : undefined, me ? eq(pads.userId, me.id) : undefined))).returning({ slug: pads.slug });
  return done ? { ok: true } : { error: "Only the person who made this page can change its PIN." };
}

export async function openWithPin(_: FormState, form: FormData): Promise<FormState> {
  const slug = String(form.get("slug") ?? "");
  const pin = String(form.get("pin") ?? "").trim();
  if (!/^\d{6}$/.test(pin)) return { error: "The PIN has 6 digits." };
  const problem = await tryPin(slug, pin);
  if (problem) return { error: problem };
  redirect(`/unote/${encodeURIComponent(slug)}`);
}

export async function openWithKey(slug: string, key: string) {
  return typeof slug === "string" && typeof key === "string" && tryKey(slug, key);
}

/** Sets up the page named after the signed-in member. */
export async function claimMyPage(_: FormState, form: FormData): Promise<FormState> {
  const me = await getUser();
  if (!me) return { error: "Your session has expired. Sign in again." };
  const pin = String(form.get("pin") ?? "").trim();
  const problem = pinProblem(pin);
  if (problem) return { error: problem };
  if (!(await mayCreate())) return { error: TOO_MANY };
  const refused = await makePinned(me.username, pin);
  if (refused) return { error: refused };
  redirect(`/unote/${me.username}`);
}

/** Emails a link for a new PIN, if the page belongs to the account with that email. Never says whether it does. */
export async function requestPinReset(_: FormState, form: FormData): Promise<FormState> {
  const slug = String(form.get("page") ?? "").trim().toLowerCase().replace(/^.*\/unote\//, "").slice(0, 49);
  const email = z.string().trim().toLowerCase().pipe(z.email()).safeParse(form.get("email"));
  if (!slug) return { error: "Enter the name of the page." };
  if (!email.success) return { error: "Enter a valid email address." };
  const ip = await clientIp();
  if (!(await allow(`pin-reset:${ip}`, 10, 3600))) return { error: TOO_MANY };
  if (!(await passedBotCheck(form, ip))) return { error: BOT_CHECK_FAILED };
  if (!(await allow(`pin-reset:${email.data}:${ip}`, 3, 3600)) || !(await allow(`pin-reset:${email.data}`, 10, 3600))) return { error: TOO_MANY };
  const [page] = await db.select({ userId: users.id }).from(pads).innerJoin(users, eq(users.id, pads.userId))
    .where(and(eq(pads.slug, slug), isNotNull(pads.pin), eq(users.email, email.data), eq(users.status, "active")));
  // After the response, so how long the answer takes does not say whether the page and email belong together.
  if (page) after(async () => {
    const token = newToken();
    await db.delete(pinResets).where(eq(pinResets.slug, slug));
    await db.insert(pinResets).values({ tokenHash: sha256(token), slug, userId: page.userId, expiresAt: new Date(Date.now() + 3600_000) });
    await sendMail(email.data, "Reset your Unote PIN", {
      intro: `Someone asked to reset the PIN of your Unote page “${slug}”.`, button: "Choose a new PIN",
      url: `${appUrl()}/reset-pin?token=${token}`, outro: "This works for one hour. If you did not ask for it, ignore this email. Your PIN stays the same.",
    });
    await logUser(page.userId, "unote.pin_reset_requested", slug);
  });
  return { ok: "If that page belongs to that account, a reset link is on its way." };
}

export async function resetPin(_: FormState, form: FormData): Promise<FormState> {
  const pin = String(form.get("pin") ?? "").trim();
  const problem = pinProblem(pin);
  if (problem) return { error: problem };
  if (!(await allow(`pin-reset-use:${await clientIp()}`, 10, 3600))) return { error: TOO_MANY };
  const hash = await hashPassword(pin);
  const done = await db.transaction(async (tx) => {
    // Delete-returning makes the token single-use even under concurrent requests.
    const [row] = await tx.delete(pinResets).where(and(eq(pinResets.tokenHash, sha256(String(form.get("token") ?? ""))), gt(pinResets.expiresAt, new Date()))).returning();
    if (!row) return null;
    // The new revision wakes open tabs, which then find themselves locked out.
    const [page] = await tx.update(pads).set({ pin: hash, revision: sql`${pads.revision} + 1` })
      .where(and(eq(pads.slug, row.slug), eq(pads.userId, row.userId), isNotNull(pads.pin))).returning({ slug: pads.slug });
    return page ? row : null;
  });
  if (!done) return { error: "This reset link is invalid or has expired. Request a new one." };
  await forgetTries(done.slug);
  await remember(done.slug, hash);
  await logUser(done.userId, "unote.pin_reset", done.slug);
  await notify(done.userId, `The PIN of your Unote page “${done.slug}” was reset. If this was not you, change it now.`, `/unote/${done.slug}`);
  redirect(`/unote/${done.slug}`);
}
