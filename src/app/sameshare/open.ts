"use server";

import { redirect } from "next/navigation";
import { slugify } from "@/lib/utils";
import { randomId } from "@/server/crypto";

export async function openShare(form: FormData) {
  const raw = String(form.get("name") ?? "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^[-_]+/, "").slice(0, 49);
  const slug = raw.length >= 2 ? raw : slugify(raw) ? `${slugify(raw)}-${randomId(6)}` : `note-${randomId(12)}`;
  redirect(`/sameshare/${slug}`);
}
