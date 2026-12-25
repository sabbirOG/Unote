import { NextResponse } from "next/server";
import { saveBackup } from "@/server/backup";
import { removeAbandoned, tidy } from "@/server/cleanup";
import { notifyAdmins } from "@/server/notify";
import { recordProblem } from "@/server/problems";
import { allow } from "@/server/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Called once a day by the schedule in vercel.json: saves a copy of the database, then clears out rows that
 * have expired and files nobody published. It needs no secret: the copy stays in private storage, nothing is returned, and it runs at
 * most once in 20 hours whoever calls it.
 */
export async function GET() {
  if (!(await allow("backup", 1, 20 * 3600))) return NextResponse.json({ ok: true, skipped: true });
  // Neither stops the other.
  let ok = true;
  for (const [name, job] of [["backup", saveBackup], ["cleanup", tidy], ["unpublished files", removeAbandoned]] as const) {
    await job().catch(async (err) => {
      ok = false;
      console.error(`[nightly] ${name} failed`, err);
      await recordProblem(`Nightly ${name}`, err);
      if (name === "backup") await notifyAdmins("Last night's backup failed.", "/admin", { kind: "warning" });
    });
  }
  return NextResponse.json({ ok }, { status: ok ? 200 : 500 });
}
