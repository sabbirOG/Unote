import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readShare } from "@/server/unote";
import { accessTo } from "@/server/unote-pin";
import { ShareEditor } from "./editor";
import { PinGate } from "./pin-gate";

export const metadata: Metadata = { title: "Unote", robots: { index: false } };

export default async function UnotePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9][a-z0-9_-]{1,48}$/.test(slug)) notFound();
  const access = await accessTo(slug);
  if (!access.open) return <PinGate slug={slug} />;
  return <ShareEditor key={slug} slug={slug} initial={await readShare(slug)} owner={access.owner} pinKey={access.key} />;
}
