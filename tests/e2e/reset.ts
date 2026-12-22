import { mkdirSync, rmSync } from "node:fs";

// Only ever removes the dedicated test directory.
rmSync(".data/e2e", { recursive: true, force: true });
mkdirSync(".data/e2e", { recursive: true });
