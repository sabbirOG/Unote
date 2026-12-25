import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthTabs } from "@/components/auth-tabs";
import { AuthField } from "@/components/auth-field";
import { ActionForm, FieldError, Submit } from "@/components/form";
import { Turnstile } from "@/components/turnstile";
import { UniversityField } from "@/components/university-field";
import { safeNext } from "@/lib/utils";
import { register } from "@/server/actions/auth";
import { getUser } from "@/server/auth";
import { getTaxonomy } from "@/server/queries";
import { getSettings } from "@/server/settings";
import { turnstileSiteKey } from "@/server/turnstile";

export const metadata: Metadata = { title: "Create an account", robots: { index: false } };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getUser()) redirect(next);
  if (!(await getSettings()).allowRegistration) {
    return <><h1 className="text-center text-4xl font-semibold sm:text-6xl">Registrations are closed</h1><p className="mt-3 mb-8 text-center sm:text-lg">Existing members can still <Link href="/login" className="link">log in</Link>.</p></>;
  }
  const { universities } = await getTaxonomy();
  return (
    <>
      <h1 className="text-center text-4xl font-semibold sm:text-6xl">Create your account</h1>
      <p className="mt-3 mb-8 text-center sm:text-lg">Free, and takes a minute. Your notes are filed under your university.</p>
      <ActionForm action={register} className="auth-wide space-y-5">
        <input type="hidden" name="next" value={next} />
        <div className="grid gap-5 sm:grid-cols-2">
          <AuthField icon="name" label="Full name" name="displayName" autoComplete="name" required maxLength={60} />
          <AuthField icon="username" label="Username" name="username" autoComplete="username" required maxLength={24} hint="3–24 letters, numbers or underscores" />
          <AuthField icon="email" placeholder="you@example.com" label="Email" name="email" type="email" autoComplete="email" required />
          <AuthField icon="password" label="Password" name="password" type="password" autoComplete="new-password" required hint="At least 8 characters with a letter and a number" />
        </div>
        <UniversityField look="soft" universities={universities} required allowNone />
        <Turnstile siteKey={turnstileSiteKey()} />
        <div className="flex flex-col items-center justify-between gap-4 pt-1 sm:flex-row">
          <div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="terms" className="mt-1 size-4 shrink-0 accent-brand" />
            <span>I accept the <Link className="link" href="/terms" target="_blank">terms</Link> and <Link className="link" href="/guidelines" target="_blank">guidelines</Link>.</span>
          </label>
          <FieldError name="terms" />
          </div>
          <Submit className="btn btn-primary min-h-14 w-full px-8 text-base sm:w-auto">Create account</Submit>
        </div>
      </ActionForm>
      <AuthTabs active="register" next={next} />
    </>
  );
}
