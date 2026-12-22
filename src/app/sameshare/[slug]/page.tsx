import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readShare } from "@/server/actions/sameshare";
import { ShareEditor } from "./editor";

export const metadata: Metadata = { title: "SameShare", robots: { index: false } };

export default async function SameSharePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9][a-z0-9_-]{1,48}$/.test(slug)) notFound();
  const initial = (await readShare(slug))!;
  return <ShareEditor key={slug} slug={slug} initial={initial} />;
}
