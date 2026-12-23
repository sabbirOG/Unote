import { cookies } from "next/headers";
import { newToken, sha256 } from "./crypto";

// Unote needs no account, so a page belongs to the browser that made it, known by this cookie.
const COOKIE = "unote_owner";

/** The stored form of this browser's ownership, or null if it has never made a private page. */
export async function ownerHash() {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? sha256(token) : null;
}

/** As above, giving the browser a token first if it has none. */
export async function claimOwner() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value ?? newToken();
  jar.set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 400 * 24 * 60 * 60 });
  return sha256(token);
}
