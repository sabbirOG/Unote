"use server";

import { redirect } from "next/navigation";
import { cleanName, KEY_LENGTH, privateSlug } from "@/lib/unote";
import { randomId } from "@/server/crypto";

export async function openShare(form: FormData) {
  const name = String(form.get("name") ?? "");
  const open = cleanName(name).slice(0, 49).replace(/[-_]+$/, "");
  if (form.get("access") === "public" && open.length >= 2) redirect(`/unote/${open}`);
  redirect(`/unote/${privateSlug(name, randomId(KEY_LENGTH))}`);
}
