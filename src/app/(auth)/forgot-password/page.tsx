import type { Metadata } from "next";
import Link from "next/link";
import { AuthField } from "@/components/auth-field";
import { ActionForm, Submit } from "@/components/form";
import { Turnstile } from "@/components/turnstile";
import { requestReset } from "@/server/actions/auth";
import { turnstileSiteKey } from "@/server/turnstile";

export const metadata: Metadata = { title: "Forgot password", robots: { index: false } };

// The keys are read when the page is opened, not when the site is built.
export const dynamic = "force-dynamic";

export default function ForgotPage() {
  return (
    <>
      <h1 className="text-center text-4xl font-semibold sm:text-6xl">Reset your password</h1>
      <p className="mt-3 mb-8 text-center sm:text-lg">Enter your email and we will send a link that works for one hour.</p>
      <ActionForm action={requestReset} className="space-y-5" inlineSuccess resetOnSuccess>
        <AuthField icon="email" placeholder="you@example.com" label="Email" name="email" type="email" autoComplete="email" required />
        <Turnstile siteKey={turnstileSiteKey()} />
        <Submit className="btn btn-primary mt-2 min-h-14 w-full text-base">Send reset link</Submit>
      </ActionForm>
      <p className="mt-5 text-center text-sm"><Link href="/login" className="link">Back to log in</Link></p>
    </>
  );
}
