import { desc, eq, sql } from "drizzle-orm";
import { ActionForm, Field, Submit } from "@/components/form";
import { PageHeader } from "@/components/ui";
import { db, schema } from "@/db";
import { formatDate, plural } from "@/lib/utils";
import { sendAnnouncement } from "@/server/actions/admin";
import { requireAdmin } from "@/server/auth";

const { users, adminActivities } = schema;

export default async function Announce() {
  await requireAdmin();
  const [[{ n }], sent] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(users).where(eq(users.status, "active")),
    db.select().from(adminActivities).where(eq(adminActivities.action, "announcement.send")).orderBy(desc(adminActivities.id)).limit(20),
  ]);
  return (
    <>
      <PageHeader title="Announcements" description={`Sends a notification to all ${plural(n, "member")}. It cannot be taken back.`} />
      <ActionForm action={sendAnnouncement} className="card mt-6 max-w-2xl space-y-4 p-6" resetOnSuccess>
        <Field as="textarea" label="Message" name="message" rows={4} maxLength={400} required style={{ resize: "none" }} />
        <Field label="Link" name="link" optional maxLength={300} placeholder="/notes or https://…" hint="Opens when the notification is pressed" />
        <Submit>Send to everyone</Submit>
      </ActionForm>
      {sent.length > 0 && (
        <section className="mt-8 max-w-2xl">
          <h2 className="text-xl font-semibold">Sent</h2>
          <ul className="card mt-3 divide-y divide-line">
            {sent.map((s) => (
              <li key={s.id} className="px-4 py-3 text-sm"><p className="break-words whitespace-pre-line">{s.detail}</p><p className="mt-1 text-xs text-muted">{formatDate(s.createdAt)} · {s.target}</p></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
