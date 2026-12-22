import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, Field, Submit } from "@/components/form";
import { safeNext } from "@/lib/utils";
import { login } from "@/server/actions/auth";
import { getUser } from "@/server/auth";

export const metadata: Metadata = { title: "Log in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getUser()) redirect(next);
  return (
    <>
      <h1 className="text-2xl font-semibold">Welcome back</h1>
      <p className="mt-1 mb-6 text-sm text-muted">Log in to save, review and upload.</p>
      <ActionForm action={login} className="space-y-4">
        <input type="hidden" name="next" value={next} />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <div className="text-right text-sm"><Link href="/forgot-password" className="link">Forgot password?</Link></div>
        <Submit className="btn btn-primary w-full">Log in</Submit>
      </ActionForm>
      <p className="mt-5 text-center text-sm text-muted">New here? <Link className="link" href={`/register?next=${encodeURIComponent(next)}`}>Create an account</Link></p>
    </>
  );
}
