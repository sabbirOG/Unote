import { createHmac } from "node:crypto";
import type { LiveMessage } from "@/lib/notifications";

const config = () => {
  const url = process.env.REALTIME_URL?.replace(/\/$/, "");
  const secret = process.env.REALTIME_SECRET;
  return url && secret ? { url, secret } : null;
};

/** The address a member's browser listens on, good for one minute. Null when live delivery is off. */
export function liveAddress(userId: string) {
  const live = config();
  if (!live) return null;
  const value = `${userId}.${Date.now() + 60_000}`;
  const signature = createHmac("sha256", live.secret).update(value).digest("hex");
  return `${live.url.replace(/^http/, "ws")}/connect?ticket=${value}.${signature}`;
}

/** Pushes to every open tab of one member. The database already has it, so a failure only delays it. */
export async function publish(userId: string, message: LiveMessage) {
  const live = config();
  if (!live) return;
  try {
    const res = await fetch(`${live.url}/publish`, {
      method: "POST",
      headers: { Authorization: `Bearer ${live.secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ user: userId, message }),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) console.error("[live] publish refused", res.status);
  } catch (err) {
    console.error("[live] publish failed", (err as Error).name);
  }
}
