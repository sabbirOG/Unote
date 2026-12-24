import type { Metadata } from "next";
import Link from "next/link";
import { AuthField } from "@/components/auth-field";
import { ActionForm, Submit } from "@/components/form";
import { PIN_FIELD } from "@/lib/unote";
import { resetPin } from "@/server/actions/unote";

export const metadata: Metadata = { title: "Choose a new PIN", robots: { index: false }, referrer: "no-referrer" };

export default async function ResetPinPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  if (!token) return <><h1 className="text-center text-4xl font-semibold sm:text-6xl">Missing reset link</h1><p className="mt-3 mb-8 text-center sm:text-lg"><Link href="/forgot-pin" className="link">Request a new one</Link>.</p></>;
  return (
    <>
      <h1 className="text-center text-4xl font-semibold sm:text-6xl">Choose a new PIN</h1>
      <ActionForm action={resetPin} className="mt-6 space-y-4">
        <input type="hidden" name="token" value={token} />
        <AuthField icon="password" label="New 6-digit PIN" name="pin" {...PIN_FIELD} hint="Everyone you shared the page with needs the new PIN." />
        <Submit className="btn btn-primary mt-2 min-h-14 w-full text-base">Save new PIN</Submit>
      </ActionForm>
      <p className="mt-5 text-center text-sm"><Link href="/forgot-pin" className="link">Request a new link</Link></p>
    </>
  );
}
