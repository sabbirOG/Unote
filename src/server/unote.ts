import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Share, SaveResult, Writer } from "@/lib/unote";

const { pads } = schema;
export const validSlug = (slug: string) => /^[a-z0-9_][a-z0-9_-]{1,48}$/.test(slug);

/** A page that does not exist yet is revision 0. */
export async function readShare(slug: string): Promise<Share> {
  const [row] = await db.select().from(pads).where(eq(pads.slug, slug));
  return { content: row?.content ?? "", revision: row?.revision ?? 0, writer: row?.writer ?? null, revoked: row?.revoked ?? false };
}

export async function revisionOf(slug: string) {
  const [row] = await db.select({ revision: pads.revision }).from(pads).where(eq(pads.slug, slug));
  return row?.revision ?? 0;
}

const recent = new Map<string, { at: number; revision: Promise<number> }>();
/** The same, shared by everyone waiting on this server for up to `ms`, so a class on one page asks no more than one reader does. */
export function sharedRevision(slug: string, ms = 120) {
  const known = recent.get(slug);
  if (known && Date.now() - known.at < ms) return known.revision;
  const entry = { at: Date.now(), revision: revisionOf(slug) };
  recent.set(slug, entry);
  entry.revision.catch(() => recent.delete(slug));
  if (recent.size > 1000) for (const [key, { at }] of recent) if (Date.now() - at > 5000) recent.delete(key);
  return entry.revision;
}

/** Writes only if nobody else saved since `base`; otherwise hands back their version. */
export async function writeShare(slug: string, content: string, base: number, writer: Writer, owner: string | null = null): Promise<SaveResult> {
  const [saved] = base === 0
    ? await db.insert(pads).values({ slug, content, revision: 1, writer, owner }).onConflictDoNothing().returning({ revision: pads.revision })
    : await db.update(pads)
        .set({ content, writer, revision: sql`${pads.revision} + 1`, updatedAt: new Date() })
        .where(and(eq(pads.slug, slug), eq(pads.revision, base), eq(pads.revoked, false)))
        .returning({ revision: pads.revision });
  if (saved) {
    recent.delete(slug);
    return { status: "saved", revision: saved.revision };
  }
  const current = await readShare(slug);
  return current.revoked ? { status: "revoked" } : { status: "conflict", ...current };
}
