import { mkdirSync, rmSync } from "node:fs";

// Only ever removes the dedicated test directories.
const dir = process.env.DATA_DIR === ".data/e2e-apart" ? ".data/e2e-apart" : ".data/e2e";
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
