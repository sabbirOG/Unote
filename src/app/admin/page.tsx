import { desc, eq, sql } from "drizzle-orm";
import { ConfirmAction } from "@/components/confirm";
import { PageHeader } from "@/components/ui";
import { db, schema } from "@/db";
import { formatBytes, formatCount, plural } from "@/lib/utils";
import { requireAdmin } from "@/server/auth";
import { clearProblems } from "@/server/actions/admin";
import { backupKey } from "@/server/backup";
import { MAIL_LIMIT, mailsToday, PROBLEM_DAYS } from "@/server/problems";
import { subjectCounts } from "@/server/queries";
import { storage } from "@/server/storage";

const { notes, users, downloads, reviews, comments, pads, problems } = schema;

/** Whether last night's or today's copy of the database exists. Null when storage does not answer. */
const backedUp = () => Promise.all([0, 1].map((day) => storage().size(backupKey(day)))).then((sizes) => sizes.some((s) => s !== null), () => null);

export default async function AdminHome() {
  await requireAdmin();
  const n = sql<number>`count(*)::int`;
  const [[totals], [u], [r], [c], [p], daily, subjects, mails, backup, troubles] = await Promise.all([
    db.select({
      total: n,
      approved: sql<number>`(count(*) filter (where ${notes.status} = 'approved'))::int`,
      pending: sql<number>`(count(*) filter (where ${notes.status} = 'pending'))::int`,
      downloads: sql<number>`coalesce(sum(${notes.downloadCount}),0)::int`,
      views: sql<number>`coalesce(sum(${notes.viewCount}),0)::int`,
      bytes: sql<string>`coalesce(sum(${notes.fileSize}),0)`,
    }).from(notes),
    db.select({ n, suspended: sql<number>`(count(*) filter (where ${eq(users.status, "suspended")}))::int` }).from(users),
    db.select({ n }).from(reviews),
    db.select({ n }).from(comments),
    db.select({ n }).from(pads),
    db.select({ day: sql<string>`to_char(${downloads.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`, n })
      .from(downloads).where(sql`${downloads.createdAt} > now() - interval '14 days'`).groupBy(sql`1`),
    subjectCounts(),
    mailsToday(),
    backedUp(),
    db.select().from(problems).orderBy(desc(problems.lastAt)).limit(20),
  ]);
  const byDay = new Map(daily.map((d) => [d.day, d.n]));
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.now() - (13 - i) * 86_400_000).toISOString().slice(0, 10));
  const max = Math.max(1, ...days.map((d) => byDay.get(d) ?? 0));
  const top = subjects.filter((s) => s.count).slice(0, 6);

  const tiles: Array<[string, string]> = [
    ["Resources", formatCount(totals.total)], ["Published", formatCount(totals.approved)], ["Pending", formatCount(totals.pending)],
    ["Users", formatCount(u.n)], ["Suspended", formatCount(u.suspended)], ["Downloads", formatCount(totals.downloads)],
    ["Views", formatCount(totals.views)], ["Reviews", formatCount(r.n)], ["Comments", formatCount(c.n)],
    ["Unote pages", formatCount(p.n)], ["Storage used", formatBytes(Number(totals.bytes))],
    ["Emails today", `${mails} of ${MAIL_LIMIT}`], ["Backup since yesterday", backup === null ? "Unknown" : backup ? "Done" : "Missing"],
  ];

  return (
    <>
      <PageHeader title="Platform statistics" />
      <dl className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map(([label, value]) => (
          <div key={label} className="card flex flex-col-reverse p-4"><dt className="text-sm text-muted">{label}</dt><dd className="font-display text-2xl font-semibold">{value}</dd></div>
        ))}
      </dl>
      <section className="card mt-6 p-5">
        <h2 className="text-lg font-semibold">Downloads, last 14 days</h2>
        <ul className="mt-4 flex h-36 items-end gap-1" aria-label="Daily downloads">
          {days.map((d) => (
            <li key={d} className="group flex h-full flex-1 flex-col justify-end" title={`${d}: ${byDay.get(d) ?? 0}`}>
              <span className="mb-1 text-center text-xs text-muted tabular-nums">{byDay.get(d) || ""}</span>
              <span className="block rounded-t bg-marker group-hover:bg-ink" style={{ height: `${((byDay.get(d) ?? 0) / max) * 80}%`, minHeight: 2 }} />
              <span className="sr-only">{d}: {byDay.get(d) ?? 0}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 flex justify-between text-xs text-muted"><span>{days[0]}</span><span>{days[13]}</span></p>
      </section>
      {top.length > 0 && (
        <section className="card mt-6 p-5">
          <h2 className="text-lg font-semibold">Resources by subject</h2>
          <ul className="mt-3 space-y-2">
            {top.map((s) => (
              <li key={s.slug} className="grid grid-cols-[10rem_1fr_2rem] items-center gap-3 text-sm">
                <span className="truncate">{s.name}</span>
                <span className="h-2 rounded bg-sunken"><span className="block h-full rounded bg-marker" style={{ width: `${(s.count / top[0].count) * 100}%` }} /></span>
                <span className="text-right tabular-nums">{s.count}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="card mt-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Problems on the server</h2>
          {troubles.length > 0 && <ConfirmAction action={clearProblems} fields={{}} trigger="Clear" triggerLabel="Clear the list" title="Clear the list?" description="Do this once they were looked at. New ones will show up again." confirmLabel="Clear" />}
        </div>
        {!troubles.length ? <p className="mt-2 text-sm text-muted">None in the last {PROBLEM_DAYS} days.</p> : (
          <ul className="mt-2 divide-y divide-line text-sm">
            {troubles.map((t) => (
              <li key={t.key} className="py-2.5">
                <p className="break-words">{t.message}</p>
                <p className="mt-0.5 text-xs text-muted">{t.place} · {plural(t.count, "time")} · last <time dateTime={t.lastAt.toISOString()}>{t.lastAt.toISOString().slice(0, 16).replace("T", " ")} UTC</time></p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
