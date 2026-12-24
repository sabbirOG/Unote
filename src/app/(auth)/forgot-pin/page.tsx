import type { Metadata } from "next";
import Link from "next/link";
import { AuthField } from "@/components/auth-field";
import { ActionForm, Submit } from "@/components/form";
import { Turnstile } from "@/components/turnstile";
import { requestPinReset } from "@/server/actions/unote";
import { turnstileSiteKey } from "@/server/turnstile";
import { validSlug } from "@/server/unote";

export const metadata: Metadata = { title: "Forgot PIN", robots: { index: false } };

export default async function ForgotPinPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { page } = await searchParams;
  const slug = typeof page === "string" && validSlug(page) ? page : "";
  return (
    <>
      <h1 className="text-center text-4xl font-semibold sm:text-6xl">Reset your PIN</h1>
      <p className="mt-3 mb-8 text-center sm:text-lg">Enter the email of the account that made the page. We will send a link that works for one hour.</p>
      <ActionForm action={requestPinReset} className="space-y-5" inlineSuccess>
        <AuthField icon="username" label="Unote page name" name="page" defaultValue={slug} autoComplete="off" autoCapitalize="none" maxLength={49} required />
        <AuthField icon="email" placeholder="you@example.com" label="Email" name="email" type="email" autoComplete="email" required hint="Pages made without an account have no email, so their PIN cannot be reset this way." />
        <Turnstile siteKey={turnstileSiteKey()} />
        <Submit className="btn btn-primary mt-2 min-h-14 w-full text-base">Send reset link</Submit>
      </ActionForm>
      <p className="mt-5 text-center text-sm"><Link href={slug ? `/unote/${slug}` : "/unote"} className="link">Back to the page</Link></p>
    </>
  );
}
