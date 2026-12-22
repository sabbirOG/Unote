import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, Field, FieldError, Submit } from "@/components/form";
import { safeNext } from "@/lib/utils";
import { register } from "@/server/actions/auth";
import { getUser } from "@/server/auth";
import { getTaxonomy } from "@/server/queries";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Create an account" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getUser()) redirect(next);
  if (!(await getSettings()).allowRegistration) {
    return <><h1 className="text-2xl font-semibold">Registrations are closed</h1><p className="mt-2 text-muted">Existing members can still <Link href="/login" className="link">log in</Link>.</p></>;
  }
  const { universities } = await getTaxonomy();
  return (
    <>
      <h1 className="text-2xl font-semibold">Create your account</h1>
      <p className="mt-1 mb-6 text-sm text-muted">Free, and takes a minute.</p>
      <ActionForm action={register} className="space-y-4">
        <input type="hidden" name="next" value={next} />
        <Field label="Full name" name="displayName" autoComplete="name" required maxLength={60} />
        <Field label="Username" name="username" autoComplete="username" required maxLength={24} hint="Shown on your public profile" />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete="new-password" required hint="At least 8 characters with a letter and a number" />
        <Field as="select" label="University" name="universityId" required defaultValue="" hint="Your notes are filed here for your classmates">
          <option value="">Choose your university</option>
          {universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          <option value="none">Mine is not listed</option>
        </Field>
        <div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="terms" className="mt-1 size-4 accent-brand" />
            <span>I accept the <Link className="link" href="/terms" target="_blank">terms</Link> and <Link className="link" href="/guidelines" target="_blank">guidelines</Link>.</span>
          </label>
          <FieldError name="terms" />
        </div>
        <Submit className="btn btn-primary w-full">Create account</Submit>
      </ActionForm>
      <p className="mt-5 text-center text-sm text-muted">Already registered? <Link className="link" href={`/login?next=${encodeURIComponent(next)}`}>Log in</Link></p>
    </>
  );
}
