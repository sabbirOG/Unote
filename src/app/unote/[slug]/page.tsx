import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getUser } from "@/server/auth";
import { readShare, validSlug } from "@/server/unote";
import { accessTo, memberNamed } from "@/server/unote-pin";
import { ShareEditor } from "./editor";
import { MemberGate } from "./member-gate";
import { PinGate } from "./pin-gate";

export const metadata: Metadata = { title: "Unote", robots: { index: false } };

export default async function UnotePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!validSlug(slug)) notFound();
  const access = await accessTo(slug);
  if (!access.open) return <PinGate slug={slug} />;
  const [member, me] = access.key ? [null, null] : await Promise.all([memberNamed(slug), getUser()]);
  const mine = Boolean(member && member === me?.id);
  if (member && !access.exists) return <MemberGate slug={slug} mine={mine} signedIn={Boolean(me)} />;
  return <ShareEditor key={slug} slug={slug} initial={await readShare(slug)} owner={access.owner} pinKey={access.key} claimable={mine} />;
}
