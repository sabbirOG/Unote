import { NextResponse } from "next/server";
import { getUser } from "@/server/auth";
import { liveAddress } from "@/server/realtime";

export async function GET() {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  return NextResponse.json({ url: liveAddress(user.id) }, { headers: { "Cache-Control": "private, no-store" } });
}
