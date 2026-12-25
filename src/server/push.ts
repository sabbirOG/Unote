import { and, eq, gt, inArray } from "drizzle-orm";
import { generateVAPIDKeys, sendNotification, type WebPushError } from "web-push";
import { db, schema } from "@/db";
import { appUrl } from "@/lib/utils";

const { pushSubscriptions, sessions, settings } = schema;
const KEYS = "push_keys";
type Keys = { publicKey: string; privateKey: string };

/** The browser makers' delivery services. The server sends to addresses that browsers hand in, so it must not send to any other. */
const HOSTS = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)$/;
export function isPushAddress(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.port && !url.username && HOSTS.test(url.hostname);
  } catch {
    return false;
  }
}

/** Identifies this site to those services. Made once and kept, as subscriptions are tied to it. */
async function keys(): Promise<Keys> {
  const find = async () => (await db.select().from(settings).where(eq(settings.key, KEYS)))[0]?.value as Keys | undefined;
  const known = await find();
  if (known) return known;
  await db.insert(settings).values({ key: KEYS, value: generateVAPIDKeys() }).onConflictDoNothing();
  return (await find())!;
}
export const pushPublicKey = async () => (await keys()).publicKey;

/** Shows a notification on every device where these members turned that on, with the site closed too. Never throws. */
export async function push(userIds: string[], message: string, link: string, tag: string) {
  try {
    for (let i = 0; i < userIds.length; i += 500) {
      const devices = await db.select({ endpoint: pushSubscriptions.endpoint, p256dh: pushSubscriptions.p256dh, auth: pushSubscriptions.auth })
        .from(pushSubscriptions).innerJoin(sessions, eq(sessions.id, pushSubscriptions.sessionId))
        .where(and(inArray(sessions.userId, userIds.slice(i, i + 500)), gt(sessions.expiresAt, new Date())));
      if (!devices.length) continue;
      const site = appUrl();
      const vapidDetails = { subject: site.startsWith("https://") ? site : "https://notesfornotes.vercel.app", ...(await keys()) };
      const gone: string[] = [];
      for (let j = 0; j < devices.length; j += 25) {
        await Promise.all(devices.slice(j, j + 25).map(({ endpoint, ...secrets }) =>
          sendNotification({ endpoint, keys: secrets }, JSON.stringify({ message, link, tag }), { vapidDetails, TTL: 86_400, timeout: 5000 }).catch((err: WebPushError) => {
            // The person turned it off in the browser, or removed it.
            if (err.statusCode === 404 || err.statusCode === 410) gone.push(endpoint);
            else console.error("[push] not sent", err.statusCode ?? err.message);
          })));
      }
      if (gone.length) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.endpoint, gone));
    }
  } catch (err) {
    console.error("[push] failed", err);
  }
}
