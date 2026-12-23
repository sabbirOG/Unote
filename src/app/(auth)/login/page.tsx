import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthTabs } from "@/components/auth-tabs";
import { AuthField } from "@/components/auth-field";
import { ActionForm, Submit } from "@/components/form";
import { Turnstile } from "@/components/turnstile";
import { safeNext } from "@/lib/utils";
import { login } from "@/server/actions/auth";
import { getUser } from "@/server/auth";
import { turnstileSiteKey } from "@/server/turnstile";

export const metadata: Metadata = { title: "Log in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getUser()) redirect(next);
  return (
    <>
      <h1 className="text-center text-4xl font-semibold sm:text-6xl">Welcome back</h1>
      <p className="mt-3 mb-8 text-center sm:text-lg">Your notes are where you left them.</p>
      <ActionForm action={login} className="space-y-5">
        <input type="hidden" name="next" value={next} />
        <AuthField icon="email" placeholder="you@example.com" label="Email" name="email" type="email" autoComplete="email" required />
        <AuthField icon="password" label="Password" name="password" type="password" autoComplete="current-password" required
          aside={<Link href="/forgot-password" className="font-medium text-muted underline-offset-4 hover:text-ink hover:underline">Forgot it?</Link>} />
        <Turnstile siteKey={turnstileSiteKey()} />
        <Submit className="btn btn-primary mt-2 min-h-14 w-full text-base">Log in</Submit>
      </ActionForm>
      <AuthTabs active="login" next={next} />
    </>
  );
}
