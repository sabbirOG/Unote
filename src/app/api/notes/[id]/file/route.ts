import { eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { FILE_TYPES } from "@/lib/constants";
import { logUser } from "@/server/activity";
import { getUser } from "@/server/auth";
import { canView } from "@/server/queries";
import { allow, clientIp } from "@/server/rate-limit";
import { getSettings } from "@/server/settings";
import { storage } from "@/server/storage";

const { notes, downloads } = schema;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse("Not found", { status: 404 });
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
  const ip = await clientIp();
  if (!(await allow(`file:${user?.id ?? ip}`, 240, 600))) return new NextResponse("Too many requests", { status: 429 });
  if ((await storage().size(note.fileKey)) === null) return new NextResponse("File is missing", { status: 410 });

  if (download && note.status === "approved") {
    await db.insert(downloads).values({ noteId: note.id, userId: user?.id ?? null });
    await db.update(notes).set({ downloadCount: sql`${notes.downloadCount} + 1` }).where(eq(notes.id, note.id));
    if (user) await logUser(user.id, "resource.download", note.title);
  }

  const ascii = note.fileName.replace(/[^\x20-\x7e]/g, "_");
  const inlineSafe = ["pdf", "txt", "md"].includes(note.fileExt);
  return new NextResponse(await storage().stream(note.fileKey), {
    headers: {
      "Content-Type": (!preview && FILE_TYPES[note.fileExt]?.mime) || "application/octet-stream",
      "Content-Length": String(note.fileSize),
      ...(!preview && {
        "Content-Disposition": `${download || !inlineSafe ? "attachment" : "inline"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(note.fileName)}`,
      }),
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
