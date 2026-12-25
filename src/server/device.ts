import { cookies } from "next/headers";
import { newToken, sha256 } from "./crypto";

// Visitors may vote without an account; this cookie is what makes it one vote for each device.
// It also marks a device its member has logged in on, which strangers guessing passwords cannot lock out.
const COOKIE = "device";

/** The stored form of this device's token, or null if it has never voted, reported or logged in. */
export async function deviceHash() {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? sha256(token) : null;
}

/** As above, giving the device a token first if it has none. */
export async function claimDevice() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value ?? newToken();
  jar.set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 400 * 24 * 60 * 60 });
  return sha256(token);
}
