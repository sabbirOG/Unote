"use server";

import { redirect } from "next/navigation";
import { cleanName, KEY_LENGTH, privateSlug } from "@/lib/unote";
import { db, schema } from "@/db";
import { randomId } from "@/server/crypto";
import { allow, clientIp } from "@/server/rate-limit";
import { claimOwner } from "@/server/unote-owner";

export async function openShare(form: FormData) {
  const name = String(form.get("name") ?? "");
  const open = cleanName(name).slice(0, 49).replace(/[-_]+$/, "");
  if (form.get("access") === "public" && open.length >= 2) redirect(`/unote/${open}`);
  const slug = privateSlug(name, randomId(KEY_LENGTH));
  // Saved at once, so it belongs to its maker even if a friend types in it first.
  if (await allow(`unote-new:${await clientIp()}`, 120, 600)) {
    await db.insert(schema.pads).values({ slug, content: "", revision: 1, owner: await claimOwner() }).onConflictDoNothing();
  }
  redirect(`/unote/${slug}`);
}
