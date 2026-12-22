import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readPad } from "@/server/actions/pads";
import { PadEditor } from "./editor";

export const metadata: Metadata = { title: "Pad", robots: { index: false } };

export default async function PadPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9][a-z0-9_-]{1,48}$/.test(slug)) notFound();
  const pad = await readPad(slug);
  return <PadEditor key={slug} slug={slug} initial={pad} />;
}
