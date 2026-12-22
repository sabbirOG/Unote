import "./env";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import { closeDb, db } from "../src/db";

const run = process.env.DATABASE_URL ? migratePostgres : migratePglite;
await run(db as never, { migrationsFolder: "drizzle" });
console.log("Migrations applied.");
await closeDb();
