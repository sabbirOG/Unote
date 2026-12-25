import { redirect } from "next/navigation";
import type { z } from "zod";
import type { FormState } from "@/lib/constants";

export function parse<T extends z.ZodType>(schema: T, form: FormData):
  { data: z.infer<T>; error?: never } | { data?: never; error: NonNullable<FormState> } {
  // Browsers send a line break as two characters but count it as one. The database refuses the zero character.
  const values = [...form].map(([name, value]) => [name, typeof value === "string" ? value.replace(/\r\n/g, "\n").replaceAll("\0", "") : value]);
  const result = schema.safeParse(Object.fromEntries(values));
  if (result.success) return { data: result.data };
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    fields[String(issue.path[0])] ??= issue.code === "too_big" && issue.origin === "string" && issue.message.startsWith("Too big") ? `Use at most ${issue.maximum} characters` : issue.message;
  }
  return { error: { error: "Please fix the highlighted fields.", fields } };
}

export const go = (path: string, notice: string): never =>
  redirect(`${path}${path.includes("?") ? "&" : "?"}notice=${notice}`);

/** Postgres unique-violation, however the driver wraps it. */
export function isUniqueViolation(err: unknown) {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === "23505" || e?.cause?.code === "23505";
}
