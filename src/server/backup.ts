import { gunzipSync, gzipSync } from "node:zlib";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { storage } from "./storage";

/** Every table worth keeping, parents before children. Sessions, reset links and rate limits are left out. */
export const BACKUP_TABLES = [
  "users", "universities", "departments", "university_departments", "subjects", "courses", "categories", "profiles", "follows",
  "notes", "likes", "bookmarks", "downloads", "reviews", "comments", "comment_votes", "guest_votes", "reports", "admin_activities", "user_activities",
  "settings", "pads", "notebooks", "notifications",
];
const SERIAL = ["guest_votes", "universities", "departments", "subjects", "courses", "categories", "downloads", "reviews", "comments", "reports", "admin_activities", "user_activities", "notifications"];
export const BACKUP_DAYS = 30;

type Runner = Pick<typeof db, "execute">;
async function rows<T>(run: Runner, query: SQL) {
  const result = (await run.execute(query)) as unknown as T[] | { rows: T[] };
  return Array.isArray(result) ? result : result.rows;
}

/** A gzipped JSON copy of the database. Uploaded files are not part of it; they stay in storage. */
export async function createBackup() {
  const tables = await db.transaction(async (tx) => {
    const out: Record<string, unknown[]> = {};
    for (const name of BACKUP_TABLES) {
      // Postgres writes the JSON itself, so both drivers give identical values.
      const [row] = await rows<{ data: string }>(tx, sql`select coalesce(json_agg(t), '[]')::text as data from ${sql.identifier(name)} t`);
      out[name] = JSON.parse(row.data);
    }
    return out;
  }, { isolationLevel: "repeatable read" });
  return gzipSync(JSON.stringify({ version: 1, createdAt: new Date().toISOString(), tables }));
}

export const backupKey = (daysAgo = 0) => `backups/${new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10)}.json.gz`;

/** Saves today's copy next to the uploads and drops copies past their age. */
export async function saveBackup() {
  const key = backupKey();
  await storage().put(key, await createBackup(), "application/gzip");
  // A few days of overlap clears up after a missed run.
  for (let age = BACKUP_DAYS; age < BACKUP_DAYS + 7; age++) await storage().remove(backupKey(age));
  return key;
}

/** Loads a backup into a migrated database that has no accounts yet. All or nothing. */
export async function restoreBackup(file: Buffer) {
  const { version, tables } = JSON.parse(gunzipSync(file).toString("utf8")) as { version: number; tables: Record<string, unknown[]> };
  if (version !== 1) throw new Error("Unknown backup format.");
  await db.transaction(async (tx) => {
    const [{ n }] = await rows<{ n: number }>(tx, sql`select count(*)::int as n from users`);
    if (n) throw new Error("This database already has accounts. Restore only into an empty one.");
    for (const name of [...BACKUP_TABLES].reverse()) await tx.execute(sql`delete from ${sql.identifier(name)}`);
    for (const name of BACKUP_TABLES) {
      const data = tables[name];
      if (!data?.length) continue;
      // Generated columns (the search index) are rebuilt by the database.
      const columns = await rows<{ column_name: string }>(tx, sql`select column_name from information_schema.columns
        where table_schema = 'public' and table_name = ${name} and is_generated = 'NEVER' order by ordinal_position`);
      // A column added since the backup was made is left to its default.
      const known = columns.filter((c) => c.column_name in (data[0] as object));
      const list = sql.join(known.map((c) => sql.identifier(c.column_name)), sql`, `);
      const table = sql.identifier(name);
      await tx.execute(sql`insert into ${table} (${list})
        select ${list} from json_populate_recordset(null::${table}, ${JSON.stringify(data)}::text::json)`);
    }
    // Members in copies from before emails were confirmed are taken as confirmed, as they were then.
    if (tables.users?.length && !("email_verified_at" in (tables.users[0] as object))) await tx.execute(sql`update users set email_verified_at = created_at`);
    for (const name of SERIAL) {
      await tx.execute(sql`select setval(pg_get_serial_sequence(${name}, 'id'), coalesce(max(id), 1), max(id) is not null) from ${sql.identifier(name)}`);
    }
  });
}
