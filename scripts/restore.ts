import "./env";
import { readFile } from "node:fs/promises";
import { closeDb } from "../src/db";
import { restoreBackup } from "../src/server/backup";

const file = process.argv[2];
if (!file) throw new Error("Usage: npm run db:restore -- <backup.json.gz>");
await restoreBackup(await readFile(file));
console.log("Backup restored.");
await closeDb();
