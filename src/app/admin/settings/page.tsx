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
      <input type="checkbox" name={name} defaultChecked={on} className="mt-1 size-4 accent-brand" />
      <span><span className="block text-sm font-semibold">{label}</span><span className="text-sm text-muted">{hint}</span></span>
    </label>
  );
  return (
    <>
      <PageHeader title="Platform settings" />
      <ActionForm action={saveSettings} className="card mt-6 max-w-2xl space-y-5 p-5">
        {toggle("autoApprove", "Publish uploads without review", "New and edited resources go live immediately.", s.autoApprove)}
        {toggle("allowRegistration", "Allow new registrations", "Turn off to stop new accounts.", s.allowRegistration)}
        {toggle("requireLoginToDownload", "Require an account to preview and download", "Visitors can still see titles and descriptions.", s.requireLoginToDownload)}
        <Field label="Maximum upload size (MB)" name="maxUploadMb" type="number" min={1} max={HARD_MAX_UPLOAD_MB} defaultValue={s.maxUploadMb} required />
        <Field label="Announcement banner" name="announcement" defaultValue={s.announcement} maxLength={200} optional hint="Shown at the top of every page" />
        <Submit>Save settings</Submit>
      </ActionForm>
    </>
  );
}
