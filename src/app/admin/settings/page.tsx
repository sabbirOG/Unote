import { ActionForm, Field, Submit } from "@/components/form";
import { PageHeader } from "@/components/ui";
import { HARD_MAX_UPLOAD_MB } from "@/lib/constants";
import { saveSettings } from "@/server/actions/admin";
import { requireAdmin } from "@/server/auth";
import { getSettings } from "@/server/settings";

export default async function AdminSettings() {
  await requireAdmin();
  const s = await getSettings();
  const toggle = (name: string, label: string, hint: string, on: boolean) => (
    <label className="flex items-start gap-3">
      <input type="checkbox" name={name} defaultChecked={on} className="mt-1 size-4 shrink-0 accent-brand" />
      <span><span className="block text-sm font-semibold">{label}</span><span className="text-sm text-muted">{hint}</span></span>
    </label>
  );
  return (
    <>
      <PageHeader title="Platform settings" />
      <ActionForm action={saveSettings} className="mt-6 space-y-4">
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="card space-y-5 p-6">
            <h2 className="text-xl font-semibold">Access</h2>
            {toggle("autoApprove", "Publish uploads without review", "New and edited resources go live immediately.", s.autoApprove)}
            {toggle("allowRegistration", "Allow new registrations", "Turn off to stop new accounts.", s.allowRegistration)}
            {toggle("downloadNeedsAccount", "Require an account to download", "Visitors can still read files in the browser.", s.downloadNeedsAccount)}
            {toggle("requireLoginToDownload", "Require an account to read files too", "Visitors see only titles and descriptions.", s.requireLoginToDownload)}
          </section>
          <section className="card space-y-5 p-6">
            <h2 className="text-xl font-semibold">Site</h2>
            <Field label="Maximum upload size (MB)" name="maxUploadMb" type="number" min={1} max={HARD_MAX_UPLOAD_MB} defaultValue={s.maxUploadMb} required />
            <Field label="Announcement banner" name="announcement" defaultValue={s.announcement} maxLength={200} optional hint="Shown at the top of every page" />
            <Field label="Contact email" name="contactEmail" type="email" defaultValue={s.contactEmail} maxLength={120} optional hint="Public. Shown on the terms and guidelines pages for questions and copyright complaints" />
          </section>
        </div>
        <Submit>Save settings</Submit>
      </ActionForm>
      <section className="card mt-6 space-y-3 p-5">
        <h2 className="font-semibold">Backup</h2>
        <p className="text-sm text-muted">A copy of the database is saved every night and kept for 30 days. Download one now to keep your own copy. It holds members&apos; emails, so keep it private. Uploaded files are not included.</p>
        <a href="/api/admin/backup" download className="btn btn-secondary">Download backup</a>
      </section>
    </>
  );
}
