import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { readShare } from "@/server/unote";
import { ownerHash } from "@/server/unote-owner";
import { eq } from "drizzle-orm";
import { ShareEditor } from "./editor";

export const metadata: Metadata = { title: "Unote", robots: { index: false } };

export default async function UnotePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9][a-z0-9_-]{1,48}$/.test(slug)) notFound();
  const [initial, me, [row]] = await Promise.all([
    readShare(slug),
    ownerHash(),
    db.select({ owner: schema.pads.owner }).from(schema.pads).where(eq(schema.pads.slug, slug)),
  ]);
  return <ShareEditor key={slug} slug={slug} initial={initial} owner={Boolean(me && row?.owner === me)} />;
}
