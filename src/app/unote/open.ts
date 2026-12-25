"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/lib/constants";
import { pinProblem, shortName } from "@/lib/unote";
import { TOO_MANY } from "@/server/rate-limit";
import { accessTo, makePinned, mayCreate, memberNamed, tryPin, WRONG_PIN } from "@/server/unote-pin";

/** Makes a page, or opens the one that has this name if the PIN is right. */
export async function openShare(_: FormState, form: FormData): Promise<FormState> {
  let name = shortName(String(form.get("name") ?? ""));
  const pin = String(form.get("pin") ?? "").trim();
  if (name.length < 2) return { error: "Use at least 2 letters or numbers in the name." };
  let page = await accessTo(name);
  // Underscores at the ends used to be dropped, so "_group" may be the page now called "group".
  const older = name.replace(/^[-_]+|[-_]+$/g, "");
  if (!page.exists && older !== name && older.length >= 2 && !(await memberNamed(name))) {
    const before = await accessTo(older);
    if (before.exists) [name, page] = [older, before];
  }
  if (page.exists) {
    const refused = page.open ? null : await tryPin(name, pin);
    if (refused) return { error: refused === WRONG_PIN ? `“${name}” is already used, and that is not its PIN. To make a new page, choose another name.` : refused };
    redirect(`/unote/${name}`);
  }
  const problem = pinProblem(pin);
  if (problem) return { error: problem };
  if (!(await mayCreate())) return { error: TOO_MANY };
  const refused = await makePinned(name, pin);
  if (refused) return { error: refused };
  redirect(`/unote/${name}`);
}
