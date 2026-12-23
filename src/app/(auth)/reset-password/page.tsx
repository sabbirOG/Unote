import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field, Submit } from "@/components/form";
import { resetPassword } from "@/server/actions/auth";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false }, referrer: "no-referrer" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  if (!token) return <><h1 className="text-4xl font-semibold">Missing reset link</h1><p className="mt-2 text-muted"><Link href="/forgot-password" className="link">Request a new one</Link>.</p></>;
  return (
    <>
      <h1 className="text-4xl font-semibold">Choose a new password</h1>
      <ActionForm action={resetPassword} className="mt-6 space-y-4">
        <input type="hidden" name="token" value={token} />
        <Field label="New password" name="password" type="password" autoComplete="new-password" required hint="At least 8 characters with a letter and a number" />
        <Submit className="btn btn-primary min-h-12 w-full text-base">Update password</Submit>
      </ActionForm>
      <p className="mt-5 text-center text-sm"><Link href="/forgot-password" className="link">Request a new link</Link></p>
    </>
  );
}
