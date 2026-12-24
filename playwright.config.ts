import { defineConfig } from "@playwright/test";

const port = 3200;
// E2E_DATABASE_URL and E2E_STORAGE=s3 (plus S3_* variables) run the same suite against a real
// Postgres server and S3-compatible bucket. Point them at disposable ones: data is written.
const database = process.env.E2E_DATABASE_URL ?? "";
const env = {
  DATA_DIR: ".data/e2e",
  DATABASE_URL: database,
  STORAGE_DRIVER: process.env.E2E_STORAGE ?? "local",
  GMAIL_USER: "",
  GMAIL_APP_PASSWORD: "",
  APP_URL: `http://localhost:${port}`,
  MAIL_OUTBOX_FILE: ".data/e2e/outbox.log",
  REALTIME_URL: "http://127.0.0.1:8799",
  REALTIME_SECRET: "e2e-only-live-secret",
};

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  reporter: [["list"]],
  // Uses the installed Google Chrome, so no browser download is needed.
  use: { baseURL: env.APP_URL, channel: "chrome", trace: "retain-on-failure" },
  webServer: [{
    // The live notification service, run locally. No Cloudflare account is involved.
    command: "npx wrangler dev -c realtime/wrangler.jsonc --ip 127.0.0.1 --port 8799 --persist-to .data/e2e-live --var REALTIME_SECRET:e2e-only-live-secret",
    port: 8799,
    timeout: 120_000,
    reuseExistingServer: false,
  }, {
    command: `npx tsx tests/e2e/reset.ts && npm run db:migrate && npm run db:seed -- --demo ${database ? "--force" : ""} && npx next build && npx next start -p ${port}`,
    url: env.APP_URL,
    env,
    timeout: 400_000,
    reuseExistingServer: false,
  }],
});
