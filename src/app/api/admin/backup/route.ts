import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { getUser } from "@/server/auth";
import { backupKey, createBackup } from "@/server/backup";
import { allow } from "@/server/rate-limit";

export const maxDuration = 60;

/** A fresh copy of the database for an administrator to keep somewhere else. */
export async function GET() {
  const user = await getUser();
  if (user?.role !== "admin") return new NextResponse("Not found", { status: 404 });
  if (!(await allow(`backup-download:${user.id}`, 10, 3600))) return new NextResponse("Too many requests", { status: 429 });
  const data = await createBackup();
  await db.insert(schema.adminActivities).values({ adminId: user.id, action: "backup.download", target: "database" });
  return new NextResponse(new Blob([new Uint8Array(data)]).stream(), {
    headers: {
      "Content-Type": "application/gzip",
      "Content-Disposition": `attachment; filename="notesfornotes-${backupKey().slice("backups/".length)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
