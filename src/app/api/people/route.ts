import { and, eq, ilike, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { param } from "@/lib/utils";
import { getUser } from "@/server/auth";
import { allow } from "@/server/rate-limit";

const { profiles, users } = schema;

/** Members matching a few letters of their username or name, for naming them on an upload. */
export async function GET(request: Request) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const query = param(new URL(request.url).searchParams.get("q")).replace(/^@/, "").slice(0, 40);
  if (query.length < 2) return NextResponse.json([]);
  if (!(await allow(`people:${user.id}`, 200, 600))) return new NextResponse(null, { status: 429 });
  const like = query.replace(/[\\%_]/g, "\\$&");
  const found = await db.select({ username: profiles.username, name: profiles.displayName }).from(profiles)
    .innerJoin(users, eq(users.id, profiles.userId))
    .where(and(eq(users.status, "active"), or(ilike(profiles.username, `${like}%`), ilike(profiles.displayName, `%${like}%`))))
    .orderBy(profiles.username).limit(6);
  return NextResponse.json(found, { headers: { "Cache-Control": "private, no-store" } });
}
