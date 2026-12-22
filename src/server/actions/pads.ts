"use server";

import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { PAD_MAX_CHARS } from "@/lib/constants";
import { allow, clientIp } from "../rate-limit";

const { pads } = schema;
const slugSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]{1,48}$/);

export type PadResult =
  | { status: "saved"; revision: number }
  | { status: "conflict"; revision: number; content: string }
  | { status: "error"; message: string };

export async function readPad(slug: string) {
  if (!slugSchema.safeParse(slug).success) return { content: "", revision: 0 };
  const [pad] = await db.select().from(pads).where(eq(pads.slug, slug));
  return { content: pad?.content ?? "", revision: pad?.revision ?? 0 };
}

export async function savePad(slug: string, content: string, baseRevision: number): Promise<PadResult> {
  if (!slugSchema.safeParse(slug).success || typeof content !== "string" || !Number.isInteger(baseRevision)) {
    return { status: "error", message: "Invalid pad." };
  }
  if (content.length > PAD_MAX_CHARS) return { status: "error", message: "This pad is full." };
  if (!(await allow(`pad:${await clientIp()}`, 300, 600))) return { status: "error", message: "Saving too often. Wait a moment." };

  // Optimistic concurrency: write only if nobody else saved since we last read.
  const [saved] = baseRevision === 0
    ? await db.insert(pads).values({ slug, content, revision: 1 }).onConflictDoNothing().returning({ revision: pads.revision })
    : await db.update(pads)
        .set({ content, revision: sql`${pads.revision} + 1`, updatedAt: new Date() })
        .where(and(eq(pads.slug, slug), eq(pads.revision, baseRevision)))
        .returning({ revision: pads.revision });
  if (saved) return { status: "saved", revision: saved.revision };
  return { status: "conflict", ...(await readPad(slug)) };
}
