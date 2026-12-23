"use server";

import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { isPrivate, KEY_LENGTH, privateSlug } from "@/lib/unote";
import { randomId } from "../crypto";
import { allow, clientIp } from "../rate-limit";
import { ownerHash } from "../unote-owner";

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
  const moved = await db.transaction(async (tx) => {
    const [page] = await tx.select().from(pads).where(and(eq(pads.slug, slug), eq(pads.owner, owner), eq(pads.revoked, false))).for("update");
    if (!page) return false;
    await tx.insert(pads).values({ slug: next, content: page.content, revision: 1, owner });
    // The old row stays, empty, so the old link cannot be written to again.
    await tx.update(pads).set({ content: "", writer: null, revoked: true, revision: sql`${pads.revision} + 1`, updatedAt: new Date() }).where(eq(pads.slug, slug));
    return true;
  });
  return moved ? { slug: next } : { error: "Only the person who made this page can revoke access." };
}
