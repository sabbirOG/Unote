import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Person } from "@/db/schema";
import { notifyOnce } from "./notify";

const { profiles, users } = schema;

/** Turns what was typed into what is stored: members by id, so a changed username keeps working. */
export async function resolvePeople(list: Array<{ name: string; username?: string }>): Promise<Person[]> {
  const names = list.flatMap((p) => (p.username ? [p.username] : []));
  const members = names.length
    ? await db.select({ id: users.id, username: profiles.username, name: profiles.displayName }).from(profiles)
      .innerJoin(users, eq(users.id, profiles.userId)).where(and(inArray(profiles.username, names), eq(users.status, "active")))
    : [];
  const people = new Map<string, Person>();
  for (const { name, username } of list) {
    const member = username && members.find((m) => m.username === username);
    if (member) people.set(member.id, { name: member.name, userId: member.id });
    else people.set(name.toLowerCase(), { name });
  }
  return [...people.values()];
}

/** Lets members know they were named on a public resource; each hears of it once. */
export async function tellPeople(note: { title: string; slug: string; ownerId: string }, people: Person[]) {
  const ids = people.flatMap((p) => (p.userId && p.userId !== note.ownerId ? [p.userId] : []));
  if (!ids.length) return;
  const [owner] = await db.select({ name: profiles.displayName }).from(profiles).where(eq(profiles.userId, note.ownerId));
  for (const id of ids) {
    await notifyOnce(id, `${owner.name} added you as a reference on “${note.title}”.`, `/notes/${note.slug}`, { kind: "mention", actor: owner.name });
  }
}

/** Adds each member's current name and username, for links and for editing. */
export async function withUsernames(people: Person[]): Promise<Array<{ name: string; username?: string }>> {
  const ids = people.flatMap((p) => (p.userId ? [p.userId] : []));
  const rows = ids.length ? await db.select().from(profiles).where(inArray(profiles.userId, ids)) : [];
  return people.map((p) => {
    const member = rows.find((r) => r.userId === p.userId);
    return member ? { name: member.displayName, username: member.username } : { name: p.name };
  });
}
