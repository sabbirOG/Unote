import { eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, schema } from "@/db";
import { sha256, verifyPassword } from "./crypto";
import { allow, clientIp } from "./rate-limit";
import { ownerHash } from "./unote-owner";

const { pads, rateLimits } = schema;
const cookieName = (slug: string) => `unote_pin_${slug}`;

/**
 * What a browser keeps after giving the right PIN, and what the QR code carries. It is made from the stored
 * hash, whose salt is random, so it cannot be worked out from the PIN and dies when the PIN changes.
 */
const keyFor = (slug: string, pinHash: string) => sha256(`unote-pin.${slug}.${pinHash}`);

/** Whether this browser may see a page. `key` is null for pages that have no PIN. */
export async function accessTo(slug: string): Promise<{ open: boolean; owner: boolean; key: string | null }> {
  const [[row], me] = await Promise.all([
    db.select({ pin: pads.pin, owner: pads.owner }).from(pads).where(eq(pads.slug, slug)),
    ownerHash(),
  ]);
  const owner = Boolean(me && row?.owner === me);
  if (!row?.pin) return { open: true, owner, key: null };
  const key = keyFor(slug, row.pin);
  const open = owner || (await cookies()).get(cookieName(slug))?.value === key;
  return { open, owner, key: open ? key : null };
}

async function remember(slug: string, key: string) {
  (await cookies()).set(cookieName(slug), key, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 30 * 24 * 60 * 60 });
}

/** Opens a page with its PIN. Null on success, otherwise what went wrong. */
export async function tryPin(slug: string, pin: string): Promise<string | null> {
  const [row] = await db.select({ pin: pads.pin }).from(pads).where(eq(pads.slug, slug));
  if (!row?.pin) return null;
  // Counted before checking, so many tries sent at once cannot slip through; a right one is taken off again.
  // The second limit covers the page as a whole: a million PINs would take years, from any number of places.
  const tries = [`unote-pin:${slug}:${await clientIp()}`, `unote-pin:${slug}`];
  if (!(await allow(tries[0], 8, 900)) || !(await allow(tries[1], 40, 3600))) return "Too many wrong tries. Wait a while and try again.";
  if (!(await verifyPassword(pin, row.pin))) return "That PIN is not right.";
  for (const key of tries) await db.update(rateLimits).set({ count: sql`greatest(${rateLimits.count} - 1, 0)` }).where(eq(rateLimits.key, key));
  await remember(slug, keyFor(slug, row.pin));
  return null;
}

/** Opens a page with the key from its QR code. */
export async function tryKey(slug: string, key: string) {
  const [row] = await db.select({ pin: pads.pin }).from(pads).where(eq(pads.slug, slug));
  if (row?.pin && sha256(key) !== sha256(keyFor(slug, row.pin))) return false;
  if (row?.pin) await remember(slug, key);
  return true;
}
