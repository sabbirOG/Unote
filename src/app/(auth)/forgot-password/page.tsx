import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field, Submit } from "@/components/form";
import { requestReset } from "@/server/actions/auth";

export const metadata: Metadata = { title: "Forgot password", robots: { index: false } };

export default function ForgotPage() {
  return (
    <>
      <h1 className="text-4xl font-semibold">Reset your password</h1>
      <p className="mt-2 mb-7 text-muted">Enter your email and we will send a link that works for one hour.</p>
      <ActionForm action={requestReset} className="space-y-4" inlineSuccess resetOnSuccess>
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Submit className="btn btn-primary min-h-12 w-full text-base">Send reset link</Submit>
      </ActionForm>
      <p className="mt-5 text-center text-sm"><Link href="/login" className="link">Back to log in</Link></p>
    </>
  );
}
