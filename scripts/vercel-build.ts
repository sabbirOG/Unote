/**
 * Vercel runs this on every push. Production builds first bring the live database up to date,
 * so a change and its migration go out together. Preview builds never touch the database.
 */
import { spawnSync } from "node:child_process";

function run(command: string) {
  const { status } = spawnSync(command, { stdio: "inherit", shell: true });
  if (status !== 0) process.exit(status ?? 1);
}

if (process.env.VERCEL_ENV === "production") {
  const needed = ["DATABASE_URL", "STORAGE_DRIVER", "S3_BUCKET", "S3_ENDPOINT", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"];
  const missing = needed.filter((name) => !process.env[name]);
  if (missing.length) {
    console.error(`Set these in Vercel > Settings > Environment Variables: ${missing.join(", ")}`);
    process.exit(1);
  }
  run("npm run db:migrate");
  run("npm run db:seed -- --if-empty");
}
run("npx next build");
