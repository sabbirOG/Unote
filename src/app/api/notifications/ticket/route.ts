import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { getUser } from "@/server/auth";
import { canView } from "@/server/queries";
import { liveAddress } from "@/server/realtime";

const reply = (url: string | null) => NextResponse.json({ url }, { headers: { "Cache-Control": "private, no-store" } });

/** An address to listen on: a member's own notifications, or the discussion of a note they can see. */
export async function GET(request: Request) {
  const user = await getUser();
  const note = new URL(request.url).searchParams.get("note");
  if (note === null) return user ? reply(liveAddress(user.id)) : new NextResponse(null, { status: 401 });
  if (!z.uuid().safeParse(note).success) return new NextResponse(null, { status: 404 });
  const [row] = await db.select().from(schema.notes).where(eq(schema.notes.id, note));
  if (!row || !canView(row, user)) return new NextResponse(null, { status: 404 });
  return reply(liveAddress(row.id));
}
