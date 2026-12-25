import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { FILE_TYPES } from "@/lib/constants";
import { getUser } from "@/server/auth";
import { sameOrigin } from "@/server/http";
import { allow, TOO_MANY } from "@/server/rate-limit";
import { getSettings } from "@/server/settings";
import { storage } from "@/server/storage";
import { UNVERIFIED } from "@/server/verify";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Step 1: validate the announced file and hand out a destination for its bytes. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const user = await getUser();
  if (!user) return fail("Sign in to upload.", 401);
  if (!user.verified) return fail(UNVERIFIED, 403);
  const body = z.object({ name: z.string().min(1).max(5000), size: z.number().int().positive() })
    .safeParse(await request.json().catch(() => null));
  if (!body.success) return fail("Choose a file that is not empty.", 400);

  const ext = body.data.name.split(".").pop()?.toLowerCase() ?? "";
  if (!(ext in FILE_TYPES)) return fail(`Unsupported file type. Use ${Object.keys(FILE_TYPES).join(", ")}.`, 415);
  const { maxUploadMb } = await getSettings();
  if (body.data.size > maxUploadMb * 1024 * 1024) return fail(`Files can be at most ${maxUploadMb} MB.`, 413);
  if (!(await allow(`upload:${user.id}`, 30, 3600))) return fail(TOO_MANY, 429);

  const key = `incoming/${user.id}/${randomUUID()}.${ext}`;
  const contentType = FILE_TYPES[ext].mime;
  return NextResponse.json({ key, contentType, url: await storage().uploadUrl(key, contentType, body.data.size) });
}

/** Step 2 for local storage. With S3 the browser uploads straight to the bucket instead. */
export async function PUT(request: Request) {
  if (process.env.STORAGE_DRIVER === "s3") return fail("Not found.", 404);
  if (!sameOrigin(request)) return fail("Cross-origin request refused.", 403);
  const user = await getUser();
  if (!user) return fail("Sign in to upload.", 401);
  const key = new URL(request.url).searchParams.get("key") ?? "";
  if (!new RegExp(`^incoming/${user.id}/[0-9a-f-]{36}\\.[a-z]{2,4}$`).test(key)) return fail("Invalid upload key.", 400);
  if ((await storage().size(key)) !== null) return fail("Already uploaded.", 409);

  const limit = (await getSettings()).maxUploadMb * 1024 * 1024;
  const chunks: Uint8Array[] = [];
  let total = 0;
  // Count while reading: Content-Length can lie.
  for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
    total += chunk.length;
    if (total > limit) return fail("The file is too large.", 413);
    chunks.push(chunk);
  }
  if (!total) return fail("The file is empty.", 400);
  await storage().put(key, Buffer.concat(chunks), "application/octet-stream");
  return NextResponse.json({ ok: true });
}
