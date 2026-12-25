import { and, eq, isNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, schema } from "@/db";
import { isPrivate } from "@/lib/unote";
import { getUser } from "./auth";
import { hashPassword, sha256, verifyPassword } from "./crypto";
import { allow, clientIp, forget } from "./rate-limit";
import { claimOwner, ownerHash } from "./unote-owner";

const { pads, profiles, rateLimits, users } = schema;
const cookieName = (slug: string) => `unote_pin_${slug}`;

/**
 * What a browser keeps after giving the right PIN, and what the QR code carries. It is made from the stored
 * hash, whose salt is random, so it cannot be worked out from the PIN and dies when the PIN changes.
 */
const keyFor = (slug: string, pinHash: string) => sha256(`unote-pin.${slug}.${pinHash}`);

/** The member whose username this is. The name is kept for them, whether or not they have a page. */
export async function memberNamed(slug: string) {
  if (isPrivate(slug)) return null;
  const [member] = await db.select({ id: users.id }).from(profiles).innerJoin(users, eq(users.id, profiles.userId)).where(eq(profiles.username, slug));
  return member?.id ?? null;
}

/** Whether this browser may see a page. `key` is null for pages that have no PIN. */
export async function accessTo(slug: string): Promise<{ exists: boolean; open: boolean; owner: boolean; key: string | null }> {
  const [[row], browser] = await Promise.all([
    db.select({ pin: pads.pin, owner: pads.owner, userId: pads.userId }).from(pads).where(eq(pads.slug, slug)),
    ownerHash(),
  ]);
  if (!row) return { exists: false, open: true, owner: false, key: null };
  // A page made while signed in belongs to the account; otherwise to the browser that made it.
  const owner = row.userId ? (await getUser())?.id === row.userId : Boolean(browser && row.owner === browser);
  if (!row.pin) return { exists: true, open: true, owner, key: null };
  const key = keyFor(slug, row.pin);
  const open = owner || (await cookies()).get(cookieName(slug))?.value === key;
  return { exists: true, open, owner, key: open ? key : null };
}

/** Whether a new page may be made from here now. Members are counted by account, others by network, which a campus shares. */
export async function mayCreate() {
  const who = (await getUser())?.id ?? (await clientIp());
  return (await allow(`unote-new:${who}`, 120, 600)) && (await allow(`unote-new-day:${who}`, 300, 86_400));
}

const MB = 1024 * 1024;
/** Whether a page may become this long. Only what it grows by counts, so ordinary typing never gets near the limits. */
export async function mayGrow(slug: string, length: number) {
  const [row] = await db.select({ length: sql<number>`length(${pads.content})` }).from(pads).where(eq(pads.slug, slug));
  const more = length - (row?.length ?? 0);
  if (more <= 0) return true;
  const who = (await getUser())?.id ?? (await clientIp());
  return (await allow(`unote-grow:${who}`, 15 * MB, 86_400, more)) && (await allow("unote-grow", 60 * MB, 86_400, more));
}

/** Who a new page belongs to. */
export async function newOwner() {
  const user = await getUser();
  return user ? { userId: user.id, owner: null } : { userId: null, owner: await claimOwner() };
}

/** Makes a page with a PIN. Null on success, otherwise what went wrong. */
export async function makePinned(slug: string, pin: string): Promise<string | null> {
  const [member, me] = await Promise.all([memberNamed(slug), getUser()]);
  if (member && member !== me?.id) return `“${slug}” is a member's username, so only they can use it. Choose another name.`;
  const hash = await hashPassword(pin);
  const [made] = await db.insert(pads).values({ slug, content: "", revision: 1, pin: hash, ...(await newOwner()) }).onConflictDoNothing().returning({ slug: pads.slug });
  if (made) return null;
  // Someone may have used the member's name as a public page before; its text comes along.
  const [claimed] = member
    ? await db.update(pads).set({ pin: hash, userId: member, owner: null, revision: sql`${pads.revision} + 1` })
      .where(and(eq(pads.slug, slug), isNull(pads.pin), eq(pads.revoked, false))).returning({ slug: pads.slug })
    : [];
  return claimed ? null : `The name “${slug}” is already used. Choose another.`;
}

export async function remember(slug: string, pinHash: string) {
  (await cookies()).set(cookieName(slug), keyFor(slug, pinHash), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 30 * 24 * 60 * 60 });
}

// A member has their own count, so strangers on the same network cannot use theirs up.
const tries = async (slug: string) => [`unote-pin:${slug}:${(await getUser())?.id ?? (await clientIp())}`, `unote-pin:${slug}`];
/** A PIN reset by email also ends the block left by wrong tries. */
export async function forgetTries(slug: string) {
  for (const key of await tries(slug)) await forget(key);
}

export const WRONG_PIN = "That PIN is not right.";
/** Opens a page with its PIN. Null on success, otherwise what went wrong. */
export async function tryPin(slug: string, pin: string): Promise<string | null> {
  const [row] = await db.select({ pin: pads.pin }).from(pads).where(eq(pads.slug, slug));
  if (!row?.pin) return null;
  // Counted before checking, so many tries sent at once cannot slip through; a right one is taken off again.
  // The second limit covers the page as a whole: a million PINs would take years, from any number of places.
  const [here, anywhere] = await tries(slug);
  if (!(await allow(here, 8, 900)) || !(await allow(anywhere, 40, 3600))) return "Too many wrong tries. Wait a while and try again.";
  if (!(await verifyPassword(pin, row.pin))) return WRONG_PIN;
  for (const key of [here, anywhere]) await db.update(rateLimits).set({ count: sql`greatest(${rateLimits.count} - 1, 0)` }).where(eq(rateLimits.key, key));
  await remember(slug, row.pin);
  return null;
}

/** Opens a page with the key from its QR code. */
export async function tryKey(slug: string, key: string) {
  const [row] = await db.select({ pin: pads.pin }).from(pads).where(eq(pads.slug, slug));
  if (row?.pin && sha256(key) !== sha256(keyFor(slug, row.pin))) return false;
  if (row?.pin) await remember(slug, row.pin);
  return true;
}
