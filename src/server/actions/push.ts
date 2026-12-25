"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { getUser, sessionId } from "../auth";
import { isPushAddress, pushPublicKey } from "../push";
import { allow } from "../rate-limit";

const { pushSubscriptions } = schema;
const subscription = z.object({
  endpoint: z.string().max(1000).refine(isPushAddress),
  keys: z.object({ p256dh: z.string().regex(/^[\w-]{80,100}=?$/), auth: z.string().regex(/^[\w-]{16,30}={0,2}$/) }),
});

export async function pushKey() {
  return (await getUser()) ? pushPublicKey() : null;
}

/** Sends this member's notifications to this browser from now on. A browser belongs to whoever used it last. */
export async function savePush(input: unknown) {
  const user = await getUser();
  const session = await sessionId();
  const data = subscription.safeParse(input);
  if (!user || !session || !data.success || !(await allow(`push:${user.id}`, 60, 3600))) return false;
  const { endpoint, keys } = data.data;
  await db.insert(pushSubscriptions).values({ endpoint, sessionId: session, ...keys })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { sessionId: session, ...keys } });
  return true;
}

export async function dropPush(endpoint: string) {
  const session = await sessionId();
  if (session && typeof endpoint === "string") await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.sessionId, session)));
}
