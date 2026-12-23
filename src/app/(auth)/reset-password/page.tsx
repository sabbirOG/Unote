import type { Metadata } from "next";
import Link from "next/link";
import { AuthField } from "@/components/auth-field";
import { ActionForm, Submit } from "@/components/form";
import { resetPassword } from "@/server/actions/auth";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false }, referrer: "no-referrer" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  if (!token) return <><h1 className="text-center text-4xl font-semibold sm:text-6xl">Missing reset link</h1><p className="mt-3 mb-8 text-center sm:text-lg"><Link href="/forgot-password" className="link">Request a new one</Link>.</p></>;
  return (
    <>
      <h1 className="text-center text-4xl font-semibold sm:text-6xl">Choose a new password</h1>
      <ActionForm action={resetPassword} className="mt-6 space-y-4">
        <input type="hidden" name="token" value={token} />
        <AuthField icon="password" label="New password" name="password" type="password" autoComplete="new-password" required hint="At least 8 characters with a letter and a number" />
        <Submit className="btn btn-primary mt-2 min-h-14 w-full text-base">Update password</Submit>
      </ActionForm>
      <p className="mt-5 text-center text-sm"><Link href="/forgot-password" className="link">Request a new link</Link></p>
    </>
  );
}
