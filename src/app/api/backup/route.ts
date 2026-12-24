import { NextResponse } from "next/server";
import { saveBackup } from "@/server/backup";
import { allow } from "@/server/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Called once a day by the schedule in vercel.json. It needs no secret: the copy stays in private
 * storage, nothing is returned, and it runs at most once in 20 hours whoever calls it.
 */
export async function GET() {
  if (!(await allow("backup", 1, 20 * 3600))) return NextResponse.json({ ok: true, skipped: true });
  await saveBackup();
  return NextResponse.json({ ok: true });
}
