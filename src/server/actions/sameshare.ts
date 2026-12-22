"use server";

import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { SAMESHARE_MAX_CHARS } from "@/lib/constants";
import { allow, clientIp } from "../rate-limit";

const { pads } = schema;
const slugSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]{1,48}$/);

export type Share = { content: string; revision: number };
export type SaveResult =
  | { status: "saved"; revision: number }
  | ({ status: "conflict" } & Share)
  | { status: "error"; message: string };

/** Current page, or null when the caller already has revision `known`. A page that does not exist is revision 0. */
export async function readShare(slug: string, known?: number): Promise<Share | null> {
  if (!slugSchema.safeParse(slug).success) return { content: "", revision: 0 };
  if (known !== undefined) {
    // Most polls find nothing new, so avoid loading the text for them.
    const [head] = await db.select({ revision: pads.revision }).from(pads).where(eq(pads.slug, slug));
    if ((head?.revision ?? 0) === known) return null;
  }
  const [row] = await db.select().from(pads).where(eq(pads.slug, slug));
  return { content: row?.content ?? "", revision: row?.revision ?? 0 };
}

export async function saveShare(slug: string, content: string, baseRevision: number): Promise<SaveResult> {
  if (!slugSchema.safeParse(slug).success || typeof content !== "string" || !Number.isInteger(baseRevision)) {
    return { status: "error", message: "Invalid page." };
  }
  if (content.length > SAMESHARE_MAX_CHARS) return { status: "error", message: "This page is full." };
  // Generous because a whole campus can share one address, and typing saves about once a second.
  if (!(await allow(`sameshare:${await clientIp()}`, 3000, 600))) return { status: "error", message: "Saving too often. Wait a moment." };

  // Optimistic concurrency: write only if nobody else saved since we last read.
  const [saved] = baseRevision === 0
    ? await db.insert(pads).values({ slug, content, revision: 1 }).onConflictDoNothing().returning({ revision: pads.revision })
    : await db.update(pads)
        .set({ content, revision: sql`${pads.revision} + 1`, updatedAt: new Date() })
        .where(and(eq(pads.slug, slug), eq(pads.revision, baseRevision)))
        .returning({ revision: pads.revision });
  if (saved) return { status: "saved", revision: saved.revision };
  return { status: "conflict", ...(await readShare(slug))! };
}
