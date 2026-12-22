import { desc, eq } from "drizzle-orm";
import type { MetadataRoute } from "next";
import { db, schema } from "@/db";
import { appUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = appUrl();
  const notes = await db.select({ slug: schema.notes.slug, updatedAt: schema.notes.updatedAt }).from(schema.notes)
    .where(eq(schema.notes.status, "approved")).orderBy(desc(schema.notes.createdAt)).limit(45_000);
  return [
    ...["", "/notes", "/subjects", "/universities", "/about", "/guidelines"].map((p) => ({ url: `${base}${p}` })),
    ...notes.map((n) => ({ url: `${base}/notes/${n.slug}`, lastModified: n.updatedAt })),
  ];
}
