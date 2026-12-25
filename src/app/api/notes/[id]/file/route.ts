import { eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { FILE_TYPES } from "@/lib/constants";
import { downloadName } from "@/lib/utils";
import { logUser } from "@/server/activity";
import { getUser } from "@/server/auth";
import { canView } from "@/server/queries";
import { allow, clientIp } from "@/server/rate-limit";
import { getSettings } from "@/server/settings";
import { storage } from "@/server/storage";

const { notes, downloads } = schema;

/** A single "bytes=a-b" range inside the file; anything else gets the whole file. */
function partOf(header: string | null, size: number) {
  const match = /^bytes=(\d+)-(\d*)$/.exec(header ?? "");
  if (!match) return null;
  const start = Number(match[1]);
  const end = Math.min(match[2] ? Number(match[2]) : size - 1, size - 1);
  return start <= end ? { start, end } : null;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new NextResponse("Not found", { status: 404 });
  const [note] = await db.select().from(notes).where(eq(notes.id, id));
  const user = await getUser();
  if (!note || !canView(note, user)) return new NextResponse("Not found", { status: 404 });

  const query = new URL(request.url).searchParams;
  const download = query.has("download");
  // The in-page viewer asks for opaque bytes: download managers hijack responses that look like a PDF file.
  const preview = !download && query.has("preview");
  const settings = await getSettings();
  // Anything but the viewer's own request hands over the file, so it counts as a download.
  if (!user && (settings.requireLoginToDownload || (settings.downloadNeedsAccount && !preview))) {
    return NextResponse.redirect(new URL(`/login?next=/notes/${note.slug}`, request.url));
  }
  // The viewer asks for the parts of a long file it is showing, which takes many small requests.
  const range = preview ? partOf(request.headers.get("range"), note.fileSize) : null;
  const who = user?.id ?? (await clientIp());
  if (!(await allow(range ? `part:${who}` : `file:${who}`, range ? 3000 : 240, 600))) return new NextResponse("Too many requests", { status: 429 });
  let file: ReadableStream;
  try {
    if (!range && (await storage().size(note.fileKey)) === null) return new NextResponse("File is missing", { status: 410 });
    file = await storage().stream(note.fileKey, range ?? undefined);
  } catch (err) {
    console.error("[file] storage did not answer", note.fileKey, err);
    return new NextResponse("The file cannot be reached right now. Try again in a moment.", { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  // Counted once there is a file to send. Asking only for the headers is not a download.
  if (download && note.status === "approved" && request.method === "GET") {
    await db.transaction(async (tx) => {
      await tx.insert(downloads).values({ noteId: note.id, userId: user?.id ?? null });
      await tx.update(notes).set({ downloadCount: sql`${notes.downloadCount} + 1` }).where(eq(notes.id, note.id));
    });
    if (user) await logUser(user.id, "resource.download", note.title);
  }

  const name = downloadName(note.fileName, note.fileExt);
  const ascii = name.replace(/[^\x20-\x7e]/g, "_");
  const inlineSafe = ["pdf", "txt", "md"].includes(note.fileExt);
  return new NextResponse(file, {
    status: range ? 206 : 200,
    headers: {
      "Content-Type": (!preview && FILE_TYPES[note.fileExt]?.mime) || "application/octet-stream",
      "Content-Length": String(range ? range.end - range.start + 1 : note.fileSize),
      ...(preview && { "Accept-Ranges": "bytes" }),
      ...(range && { "Content-Range": `bytes ${range.start}-${range.end}/${note.fileSize}` }),
      ...(!preview && {
        "Content-Disposition": `${download || !inlineSafe ? "attachment" : "inline"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      }),
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
