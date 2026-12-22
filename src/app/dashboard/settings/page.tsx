import Link from "next/link";
import { ActionForm, Field, Submit } from "@/components/form";
import { PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { updateProfile } from "@/server/actions/account";
import { changePassword } from "@/server/actions/auth";
import { requireUser } from "@/server/auth";
import { getTaxonomy } from "@/server/queries";

export default async function SettingsPage() {
  const user = await requireUser("/dashboard/settings");
  const { universities, departments } = await getTaxonomy();
  return (
    <>
      <PageHeader title="Settings" />
      <div className="mt-6 max-w-2xl space-y-6">
        <section className="card p-5">
          <h2 className="mb-4 text-xl font-semibold">Profile</h2>
          <ActionForm action={updateProfile} className="space-y-4">
            <Field label="Full name" name="displayName" defaultValue={user.displayName} required maxLength={60} />
            <Field as="textarea" label="Bio" name="bio" defaultValue={user.bio} rows={3} maxLength={300} optional />
            <Field as="select" label="University" name="universityId" defaultValue={user.universityId ?? ""} optional hint="Your new notes are filed under this university">
              <option value="">Not specified</option>
              {universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </Field>
            <Field as="select" label="Department" name="departmentId" defaultValue={user.departmentId ?? ""} optional>
              <option value="">Not specified</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Field>
            <Submit>Save profile</Submit>
          </ActionForm>
        </section>
        <section className="card p-5">
          <h2 className="mb-4 text-xl font-semibold">Password</h2>
          <ActionForm action={changePassword} className="space-y-4" resetOnSuccess>
            <Field label="Current password" name="current" type="password" autoComplete="current-password" required />
            <Field label="New password" name="password" type="password" autoComplete="new-password" required hint="At least 8 characters with a letter and a number" />
            <Submit>Change password</Submit>
          </ActionForm>
        </section>
        <section className="card p-5 text-sm">
          <h2 className="mb-3 text-xl font-semibold">Account</h2>
          <p><span className="text-muted">Email:</span> {user.email}</p>
          <p><span className="text-muted">Username:</span> <Link className="link" href={`/u/${user.username}`}>@{user.username}</Link></p>
          <p><span className="text-muted">Role:</span> <span className="capitalize">{user.role}</span></p>
          <p><span className="text-muted">Joined:</span> {formatDate(user.createdAt)}</p>
        </section>
      </div>
    </>
  );
}
