import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { getUser } from "@/server/auth";
import { sameOrigin } from "@/server/http";
import { canView } from "@/server/queries";
import { getSettings } from "@/server/settings";
import { previewKey, storage } from "@/server/storage";

// A small picture of a PDF's first page, shown while the file itself loads.
const MAX = 900 * 1024;

async function find(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [note] = await db.select().from(schema.notes).where(eq(schema.notes.id, id));
  const user = await getUser();
  return note && note.fileExt === "pdf" && canView(note, user) ? { note, user } : null;
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const found = await find((await params).id);
  // The same people who may use the viewer may see its first page.
  const allowed = found && (found.user || !(await getSettings()).requireLoginToDownload);
  const image = allowed ? await storage().read(previewKey(found.note.id)).catch(() => null) : null;
  if (!image) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new NextResponse(new Uint8Array(image), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" },
  });
}

/** The viewer of the uploader or an admin draws the page and sends it here. Once the note is public, only an admin's may. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return new NextResponse(null, { status: 403 });
  const found = await find((await params).id);
  if (!found?.user || (found.user.role !== "admin" && (found.user.id !== found.note.ownerId || found.note.status === "approved"))) return new NextResponse(null, { status: 403 });
  if (Number(request.headers.get("content-length")) > MAX) return new NextResponse(null, { status: 413 });
  const image = Buffer.from(await request.arrayBuffer());
  if (image.length > MAX) return new NextResponse(null, { status: 413 });
  // The moderator approves the picture they saw, so the uploader's cannot be replaced by the uploader.
  if (found.user.role !== "admin" && (await storage().size(previewKey(found.note.id))) !== null) return new NextResponse(null, { status: 409 });
  if (image[0] !== 0xff || image[1] !== 0xd8 || image[2] !== 0xff) return new NextResponse(null, { status: 415 });
  await storage().put(previewKey(found.note.id), image, "image/jpeg");
  return new NextResponse(null, { status: 204 });
}
