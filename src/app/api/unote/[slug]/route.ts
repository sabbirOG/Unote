import { NextResponse } from "next/server";
import { z } from "zod";
import { UNOTE_MAX_CHARS } from "@/lib/constants";
import { isPrivate } from "@/lib/unote";
import { sameOrigin } from "@/server/http";
import { allow, clientIp } from "@/server/rate-limit";
import { readShare, revisionOf, validSlug, writeShare } from "@/server/unote";
import { claimOwner } from "@/server/unote-owner";
import { accessTo, memberNamed } from "@/server/unote-pin";

export const maxDuration = 30;
const HOLD_MS = 20_000;

type Context = { params: Promise<{ slug: string }> };
const locked = () => NextResponse.json({ status: "locked" }, { status: 401, headers: { "Cache-Control": "no-store" } });
const fail = (message: string, status: number) => NextResponse.json({ status: "error", message }, { status });

/**
 * The page once it differs from revision `rev`. The request is held open until then, so a change reaches
 * readers as soon as it is saved instead of at their next check. 204 means nothing changed.
 */
export async function GET(request: Request, { params }: Context) {
  const { slug } = await params;
  if (!validSlug(slug)) return fail("Invalid page.", 404);
  const query = new URL(request.url).searchParams;
  const known = Number(query.get("rev"));
  const started = Date.now();
  if (!(await accessTo(slug)).open) return locked();
  const hold = query.has("now") ? 0 : HOLD_MS;
  for (;;) {
    if ((await revisionOf(slug)) !== known) {
      const share = await readShare(slug);
      // Asked again after reading: what changed may be the PIN.
      return (await accessTo(slug)).open ? NextResponse.json(share, { headers: { "Cache-Control": "no-store" } }) : locked();
    }
    const waited = Date.now() - started;
    if (waited >= hold || request.signal.aborted) return new NextResponse(null, { status: 204 });
    // Quick while someone is likely typing, slower once the page has been quiet.
    await new Promise((done) => setTimeout(done, waited < 5000 ? 150 : 400));
  }
}

const body = z.object({
  content: z.string().max(UNOTE_MAX_CHARS, "This page is full."),
  base: z.number().int().min(0),
  writer: z.object({ id: z.string().min(8).max(40), caret: z.number().int().min(0).max(UNOTE_MAX_CHARS) }),
});

export async function POST(request: Request, { params }: Context) {
  const { slug } = await params;
  if (!sameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const data = body.safeParse(await request.json().catch(() => null));
  if (!validSlug(slug) || !data.success) return fail(data.error?.issues[0]?.message ?? "Invalid page.", 400);
  // Generous because a whole campus can share one address, and typing saves a few times a second.
  if (!(await allow(`unote:${await clientIp()}`, 6000, 600))) return fail("Saving too often. Wait a moment.", 429);
  if (!(await accessTo(slug)).open) return locked();
  const { content, base, writer } = data.data;
  if (base === 0 && (await memberNamed(slug)) && !(await accessTo(slug)).exists) return fail("This name belongs to a member.", 403);
  // Whoever writes a private page into being owns it.
  const owner = base === 0 && isPrivate(slug) ? await claimOwner() : null;
  return NextResponse.json(await writeShare(slug, content, base, writer, owner));
}
