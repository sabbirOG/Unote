import { mkdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const dataDir = () => path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.DATA_DIR || ".data");

type Holder = { db?: Db; close?: () => Promise<void> };
const holder = ((globalThis as { __unote?: Holder }).__unote ??= {});

function create(): Db {
  const url = process.env.DATABASE_URL;
  if (url) {
    // prepare:false keeps transaction-mode poolers (Neon, Supabase) working.
    // Idle connections are given back: many server instances share a small limit, and one left open through a pause may be dead.
    const client = postgres(url, { prepare: false, max: Number(process.env.DATABASE_POOL_SIZE) || 5, idle_timeout: 20, connect_timeout: 10 });
    holder.close = () => client.end();
    return drizzlePostgres(client, { schema }) as unknown as Db;
  }
  const dir = path.join(dataDir(), "pg");
  mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  holder.close = () => client.close();
  return drizzlePglite(client, { schema }) as unknown as Db;
}

/** Lazy, process-wide database handle. Nothing connects until the first query. */
export const db = new Proxy({} as Db, {
  get(_target, prop) {
    holder.db ??= create();
    const value = Reflect.get(holder.db, prop);
    return typeof value === "function" ? value.bind(holder.db) : value;
  },
});

export async function closeDb() {
  await holder.close?.();
  holder.db = undefined;
}

export { schema };
