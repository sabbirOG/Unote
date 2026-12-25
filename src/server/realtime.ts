import { createHmac } from "node:crypto";
import { after } from "next/server";
import type { LiveMessage } from "@/lib/notifications";

const config = () => {
  const url = process.env.REALTIME_URL?.replace(/\/$/, "");
  const secret = process.env.REALTIME_SECRET;
  return url && secret ? { url, secret } : null;
};

/** The address a browser listens on for a member or a note, good for one minute. Null when live delivery is off. */
export function liveAddress(channel: string) {
  const live = config();
  if (!live) return null;
  const value = `${channel}.${Date.now() + 60_000}`;
  const signature = createHmac("sha256", live.secret).update(value).digest("hex");
  return `${live.url.replace(/^http/, "ws")}/connect?ticket=${value}.${signature}`;
}

/** Pushes to every tab listening for a member or a note. The database already has it, so a failure only delays it. */
export async function publish(channel: string, message: LiveMessage | { type: "close" }) {
  const live = config();
  if (!live) return;
  try {
    const res = await fetch(`${live.url}/publish`, {
      method: "POST",
      headers: { Authorization: `Bearer ${live.secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ user: channel, message }),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) console.error("[live] publish refused", res.status);
  } catch (err) {
    console.error("[live] publish failed", (err as Error).name);
  }
}

/** Hangs up on all of a member's tabs, after their sessions ended. Those still signed in reconnect by themselves. */
export const closeLive = (userId: string) => after(() => publish(userId, { type: "close" }));
