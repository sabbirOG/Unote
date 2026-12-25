# NotesforNotes

A library for academic notes: search, preview, download, review and upload study material, with moderation and an admin dashboard. It also has **Unote**, live shared pages of text at a short address (`/unote/study-group`) opened with a PIN, and **Notebook** (`/notebook`): pages you draw or type on, download as PDF or PNG, and publish.

## Run locally

Needs Node 20.9 or newer. No database server is required: without `DATABASE_URL` an embedded Postgres is kept in `./.data`.

```bash
npm install
npm run db:migrate
npm run db:seed -- --demo   # adds a few sample accounts and notes
npm run dev                 # http://localhost:3000
```

Demo sign-ins are listed in `scripts/seed-data.ts`. The embedded database allows one process at a time, so stop the server before running `db:*` or `admin:create`.

Password reset links are printed to the server log in development.

## Stack

Next.js (App Router) · React · TypeScript · Tailwind CSS · Drizzle ORM · PostgreSQL · pdf.js · local disk or S3-compatible storage · Vitest and Playwright.

## Layout

```
src/app          pages and route handlers (/api/uploads, /api/notes/[id]/file)
src/components   shared interface pieces
src/server       auth, storage, queries, rate limiting, server actions
src/db           schema and connection
drizzle/         SQL migrations
scripts/         migrate, seed, create-admin
tests/           unit (Vitest) and browser workflows (Playwright)
```

## Database

| Area | Tables |
| --- | --- |
| Accounts | `users`, `profiles`, `sessions`, `password_resets` |
| Taxonomy | `universities`, `departments`, `subjects`, `courses`, `categories` |
| Resources | `notes` (with a generated full-text search column), `downloads` |
| Community | `likes`, `bookmarks`, `reviews`, `comments`, `reports` |
| Operations | `admin_activities`, `settings`, `pads`, `notebooks`, `rate_limits` |

Change `src/db/schema.ts`, then `npm run db:generate` and `npm run db:migrate`.

## Deploy

Set these (see `.env.example`):

| Variable | Purpose |
| --- | --- |
| `APP_URL` | Public address, used in reset emails and the sitemap |
| `DATABASE_URL` | PostgreSQL (Neon, Supabase, RDS or your own) |
| `STORAGE_DRIVER=s3` and `S3_*` | Required on serverless hosts, where local disk does not persist |
| `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION`, `INDEXNOW_KEY` | Optional. Search engine set-up, see `docs/seo-plan.md` |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Password reset email, sent from that Gmail account. Without them no email is sent in production |

Then:

```bash
npm ci
npm run db:migrate
npm run db:seed                                   # departments, subjects, categories
ADMIN_PASSWORD='at-least-12-chars' npm run admin:create -- you@example.com "Your Name"
npm run build
npm start
```

PowerShell sets the password with `$env:ADMIN_PASSWORD='...'` before the command.

**Vercel:** import the repository and set the variables above. Every push to `main` then migrates the database, adds the reference data if it is empty, builds and goes live. Run the admin command once from your machine with the production `DATABASE_URL`.

**Own server:** `STORAGE_DRIVER=local` works if `./.data` is on a disk you back up. Put the app behind a reverse proxy that serves HTTPS (sign-in cookies require it) and sets `X-Real-IP`; rate limits rely on that header.

**Bucket CORS** (for direct browser uploads):

```json
[{ "AllowedOrigins": ["https://your-domain"], "AllowedMethods": ["PUT"], "AllowedHeaders": ["content-type"] }]
```

## Tests

```bash
npm run typecheck
npm test            # unit tests
npm run test:e2e    # builds the app and drives it in your installed Google Chrome
```

The browser tests use a throwaway database in `.data/e2e`. To run them against a real Postgres server and bucket, set `E2E_DATABASE_URL`, `E2E_STORAGE=s3` and the `S3_*` variables. Use disposable ones, because the tests write data.

## Known limitations

- No virus scanning. Uploads are checked for type and size, and moderation is the other safeguard.
- Word, PowerPoint and Excel files are download-only; PDF, text and Markdown have previews.
- Search covers titles, descriptions, keywords and metadata, not the text inside files.
- New Unote pages need a PIN. Older ones without a PIN are open to anyone who has or guesses the address.
- The terms and privacy pages are starting drafts and need legal review.

## Notifications with the site closed

Members turn them on for each device under Dashboard → Notifications. They use the browsers' own free delivery services, and the keys are made on first use and kept in the `settings` table. iPhones need the site on the home screen first.

## When something breaks

Admin → Statistics lists server errors, emails sent today and whether last night's backup exists. Administrators are notified when a backup or email fails. Uploads that were never published are removed after a day.

## Backups

A copy of the database is written every night to `backups/<date>.json.gz` in the upload bucket and kept for 30 days. The same run deletes expired sessions, links and rate-limit counts, and notifications and member activity older than 90 days. Administrators can also download one from Admin → Settings. Uploaded files are not included.

To restore into an empty database, set `DATABASE_URL` to it, then:

```
npm run db:migrate
npm run db:restore -- path/to/backup.json.gz
```

## Live notifications

`realtime/` is a small Cloudflare Worker (free plan) that pushes notifications to open tabs. The database stays the record: tabs reread it when they reconnect. Without it the bell updates when a tab is returned to.

```
npx wrangler deploy -c realtime/wrangler.jsonc
npx wrangler secret put REALTIME_SECRET -c realtime/wrangler.jsonc
```

Deploy it again whenever `realtime/worker.js` changes. The site and the Worker keep working with an older version of each other, but only the current Worker ends live connections when someone logs out.

Then set `REALTIME_URL` (the Worker address) and the same `REALTIME_SECRET` on the site, and redeploy.
