import { defineConfig } from "@playwright/test";

// E2E_DATABASE_URL and E2E_STORAGE=s3 (plus S3_* variables) run the same suite against a real
// Postgres server and S3-compatible bucket. Point them at disposable ones: data is written.
const database = process.env.E2E_DATABASE_URL ?? "";
const site = (port: number, dir: string) => ({
  DATA_DIR: dir,
  DATABASE_URL: database,
  STORAGE_DRIVER: process.env.E2E_STORAGE ?? "local",
  GMAIL_USER: "",
  GMAIL_APP_PASSWORD: "",
  APP_URL: `http://localhost:${port}`,
  MAIL_OUTBOX_FILE: `${dir}/outbox.log`,
  REALTIME_URL: "http://127.0.0.1:8799",
  REALTIME_SECRET: "e2e-only-live-secret",
});
const main = site(3200, ".data/e2e");
// Tests tagged @apart get a second site with its own data and run at the same time.
// A shared outside database cannot be split like that, so there everything runs in one line.
const apart = database ? main : site(3201, ".data/e2e-apart");
const prepare = `npx tsx tests/e2e/reset.ts && npm run db:migrate && npm run db:seed -- --demo ${database ? "--force" : ""}`;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: database ? 1 : 2,
  timeout: 60_000,
  reporter: [["list"]],
  // Uses the installed Google Chrome, so no browser download is needed.
  use: { channel: "chrome", trace: "retain-on-failure" },
  projects: [
    { name: "main", grepInvert: /@apart/, use: { baseURL: main.APP_URL } },
    { name: "apart", grep: /@apart|no console errors/, use: { baseURL: apart.APP_URL } },
  ],
  webServer: [{
    // The live notification service, run locally. No Cloudflare account is involved.
    command: "npx wrangler dev -c realtime/wrangler.jsonc --ip 127.0.0.1 --port 8799 --persist-to .data/e2e-live --var REALTIME_SECRET:e2e-only-live-secret",
    port: 8799,
    timeout: 120_000,
    reuseExistingServer: false,
  }, {
    // Servers start one after the other, so the second finds the build ready.
    command: `${prepare} && npx next build && npx next start -p 3200`,
    url: main.APP_URL,
    env: main,
    timeout: 400_000,
    reuseExistingServer: false,
  }, ...(database ? [] : [{
    command: `${prepare} && npx next start -p 3201`,
    url: apart.APP_URL,
    env: apart,
    timeout: 120_000,
    reuseExistingServer: false,
  }])],
});
