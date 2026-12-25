import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { getTableName, is, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, expect, it } from "vitest";
import { closeDb, db, schema } from "@/db";
import { BACKUP_TABLES, createBackup, restoreBackup } from "@/server/backup";

const dirs: string[] = [];
async function emptyDatabase() {
  await closeDb();
  const dir = mkdtempSync(path.join(tmpdir(), "backup-"));
  dirs.push(dir);
  process.env.DATA_DIR = dir;
  delete process.env.DATABASE_URL;
  await migrate(db as never, { migrationsFolder: "drizzle" });
}
afterAll(async () => {
  await closeDb();
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

it("covers every table", () => {
  const all = Object.values(schema).filter((t) => is(t, PgTable)).map((t) => getTableName(t as PgTable));
  expect([...BACKUP_TABLES, "sessions", "push_subscriptions", "problems", "password_resets", "pin_resets", "email_verifications", "rate_limits"].sort()).toEqual(all.sort());
});

it("restores what was backed up", async () => {
  await emptyDatabase();
  const [user] = await db.insert(schema.users).values({ email: "a@unote.test", passwordHash: "hash" }).returning();
  await db.insert(schema.profiles).values({ userId: user.id, username: "asha", displayName: "আশা" });
  const [subject] = await db.insert(schema.subjects).values({ name: "Algorithms", slug: "algorithms" }).returning();
  await db.insert(schema.notes).values({ slug: "graphs", ownerId: user.id, title: "Graph search", subjectId: subject.id, fileKey: "k", fileName: "g.pdf", fileExt: "pdf", fileSize: 1 });
  await db.insert(schema.settings).values({ key: "contactEmail", value: "help@unote.test" });
  await db.insert(schema.notebooks).values({ ownerId: user.id, title: "Ink", pages: [] });
  const backup = await createBackup();

  await emptyDatabase();
  await restoreBackup(backup);
  const [restored] = await db.select().from(schema.users);
  expect(restored).toEqual(user);
  expect((await db.select().from(schema.profiles))[0].displayName).toBe("আশা");
  expect((await db.select().from(schema.settings))[0].value).toBe("help@unote.test");
  const found = await db.select().from(schema.notes).where(sql`${schema.notes.search} @@ plainto_tsquery('english', 'graph')`);
  expect(found).toHaveLength(1);
  // New rows must not collide with restored ids.
  const [next] = await db.insert(schema.subjects).values({ name: "Physics", slug: "physics" }).returning();
  expect(next.id).toBeGreaterThan(subject.id);
  await expect(restoreBackup(backup)).rejects.toThrow("already has accounts");

  // A copy made before a column existed still loads, with that column's default.
  const old = JSON.parse(gunzipSync(backup).toString("utf8"));
  for (const note of old.tables.notes) delete note.down_count;
  for (const member of old.tables.users) delete member.email_verified_at;
  await emptyDatabase();
  await restoreBackup(gzipSync(JSON.stringify(old)));
  expect((await db.select().from(schema.notes))[0].downCount).toBe(0);
  expect((await db.select().from(schema.users))[0].emailVerifiedAt).toEqual(user.createdAt);
}, 60_000);
