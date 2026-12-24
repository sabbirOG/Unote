"use server";

import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import type { FormState } from "@/lib/constants";
import { cleanName, KEY_LENGTH, pinProblem, privateSlug, shortName } from "@/lib/unote";
import { randomId } from "@/server/crypto";
import { allow, clientIp, TOO_MANY } from "@/server/rate-limit";
import { claimOwner } from "@/server/unote-owner";
import { makePinned } from "@/server/unote-pin";

export async function openShare(_: FormState, form: FormData): Promise<FormState> {
  const name = String(form.get("name") ?? "");
  const open = shortName(name);
  const access = form.get("access");
  if (access !== "private" && open.length < 2) return { error: "Use at least 2 letters or numbers in the name." };
  if (access === "public") redirect(`/unote/${open}`);
  const allowed = await allow(`unote-new:${await clientIp()}`, 120, 600);

  if (access === "pin") {
    const pin = String(form.get("pin") ?? "");
    const problem = pinProblem(pin);
    if (problem) return { error: problem };
    if (!allowed) return { error: TOO_MANY };
    const refused = await makePinned(open, pin);
    if (refused) return { error: refused };
    redirect(`/unote/${open}`);
  }

  const slug = privateSlug(cleanName(name), randomId(KEY_LENGTH));
  // Saved at once, so it belongs to its maker even if a friend types in it first.
  if (allowed) await db.insert(schema.pads).values({ slug, content: "", revision: 1, owner: await claimOwner() }).onConflictDoNothing();
  redirect(`/unote/${slug}`);
}
