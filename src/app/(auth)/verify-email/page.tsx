import { MailCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AuthField } from "@/components/auth-field";
import { ActionForm, Submit } from "@/components/form";
import { safeNext } from "@/lib/utils";
import { confirmEmail, correctEmail, resendVerification } from "@/server/actions/verify";
import { RefreshOnReturn } from "@/components/on-return";
import { go } from "@/server/actions/shared";
import { requireUser } from "@/server/auth";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false }, referrer: "no-referrer" };
const heading = "text-center text-4xl font-semibold sm:text-6xl";
const wide = "btn btn-primary min-h-14 w-full text-base";

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string; next?: string }> }) {
  const { token, next } = await searchParams;
  if (token) {
    // A press rather than opening the link confirms it, as mail scanners open links by themselves.
    return (
      <>
        <h1 className={heading}>Confirm your email</h1>
        <ActionForm action={confirmEmail} className="mt-8 space-y-4">
          <input type="hidden" name="token" value={token} />
          <Submit className={wide}>Confirm my email</Submit>
        </ActionForm>
        <p className="mt-5 text-center text-sm"><Link href="/verify-email" className="link">Get a new link</Link></p>
      </>
    );
  }
  const me = await requireUser("/verify-email");
  const onward = safeNext(next ?? null);
  if (me.verified) go(onward, "email-verified");
  return (
    <>
      <RefreshOnReturn />
      <MailCheck className="mx-auto size-12 text-brand" aria-hidden />
      <h1 className={`${heading} mt-4`}>Check your email</h1>
      <p className="mt-3 text-center break-words sm:text-lg">We sent an email to <strong>{me.email}</strong>. Press “Click to verify” in it, and this page moves on by itself. It works for 15 minutes. Until then you can read, save and vote, but not upload, comment or follow.</p>
      <ActionForm action={resendVerification} className="mt-8 space-y-3" inlineSuccess>
        <Submit className={wide}>Send the email again</Submit>
      </ActionForm>
      <details className="mt-5 text-sm">
        <summary className="cursor-pointer text-center font-semibold">Wrong email address?</summary>
        <ActionForm action={correctEmail} className="mt-4 space-y-4">
          <AuthField icon="email" label="Correct email" name="email" type="email" autoComplete="email" required />
          <Submit className="btn btn-secondary min-h-12 w-full">Change it and send again</Submit>
        </ActionForm>
      </details>
      <p className="mt-5 text-center text-sm"><Link href={onward} className="link">Continue for now</Link></p>
    </>
  );
}
