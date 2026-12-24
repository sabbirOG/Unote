"use server";

import { and, eq, isNotNull, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import type { FormState } from "@/lib/constants";
import { isPrivate, KEY_LENGTH, pinProblem, privateSlug, shortName } from "@/lib/unote";
import { hashPassword, randomId } from "../crypto";
import { allow, clientIp } from "../rate-limit";
import { ownerHash } from "../unote-owner";
import { tryKey, tryPin } from "../unote-pin";

const { pads } = schema;

/**
 * Moves a private page to a new address and closes the old one for good, so everyone who had the old
 * link loses access. Only the browser that made the page may do this.
 */
export async function revokeShare(slug: string): Promise<{ slug: string } | { error: string }> {
  const owner = await ownerHash();
  if (!owner || typeof slug !== "string" || !isPrivate(slug)) return { error: "Only the person who made this page can revoke access." };
  if (!(await allow(`unote-revoke:${await clientIp()}`, 30, 600))) return { error: "Too many tries. Wait a moment." };

  const next = privateSlug(slug, randomId(KEY_LENGTH));
  return (await move(slug, next, owner, null)) ? { slug: next } : { error: "Only the person who made this page can revoke access." };
}

/** False if the page is not theirs to move; "taken" if the new name is in use. */
function move(slug: string, next: string, owner: string, pin: string | null) {
  return db.transaction(async (tx) => {
    const [page] = await tx.select().from(pads).where(and(eq(pads.slug, slug), eq(pads.owner, owner), eq(pads.revoked, false))).for("update");
    if (!page) return false;
    const [made] = await tx.insert(pads).values({ slug: next, content: page.content, revision: 1, owner, pin }).onConflictDoNothing().returning({ slug: pads.slug });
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
  const moved = await move(slug, next, owner, await hashPassword(pin));
  if (moved === "taken") return { error: `The name “${next}” is already used. Choose another.` };
  return moved ? { slug: next } : { error: "Only the person who made this page can change its link." };
}

/** A new PIN. Everyone but the owner has to enter it, including people on the page now. */
export async function changePin(slug: string, pin: string): Promise<{ ok: true } | { error: string }> {
  const owner = await ownerHash();
  if (!owner || typeof slug !== "string") return { error: "Only the person who made this page can change its PIN." };
  const problem = pinProblem(String(pin));
  if (problem) return { error: problem };
  if (!(await allow(`unote-revoke:${await clientIp()}`, 30, 600))) return { error: "Too many tries. Wait a moment." };
  // The new revision wakes every open tab, which then finds itself locked out.
  const [done] = await db.update(pads).set({ pin: await hashPassword(pin), revision: sql`${pads.revision} + 1` })
    .where(and(eq(pads.slug, slug), eq(pads.owner, owner), isNotNull(pads.pin))).returning({ slug: pads.slug });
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
