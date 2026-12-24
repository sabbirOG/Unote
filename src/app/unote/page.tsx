import { NotebookPen } from "lucide-react";
import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { db, schema } from "@/db";
import { getUser } from "@/server/auth";
import { RecentPages, StartForm } from "./start";

export const metadata: Metadata = { title: "Unote", description: "Text that follows you to every device, on a short link with a PIN, a private link or a public name. No account needed.", alternates: { canonical: "/unote" } };

export default async function UnoteHome() {
  const me = await getUser();
  const [mine] = me ? await db.select({ pin: schema.pads.pin }).from(schema.pads).where(eq(schema.pads.slug, me.username)) : [];
  return (
    <div className="container-page pt-6">
      <PageHeader panel title="Same page, every screen" description="Name a page, type or paste, and open it on any other device. Everyone on the page sees the same text as it changes. No account needed." />
      {me && (
        <section className="card relative mx-auto -mt-6 mb-4 flex max-w-2xl flex-wrap items-center gap-3 p-5 shadow-lg">
          <div className="min-w-0 flex-1"><h2 className="font-semibold">Your page</h2><p className="truncate text-sm text-muted">/unote/{me.username} · {mine?.pin ? "opened with your PIN" : "reserved for you"}</p></div>
          <Link href={`/unote/${me.username}`} className="btn btn-dark">{mine?.pin ? "Open" : "Set up"}</Link>
        </section>
      )}
      <StartForm raised={!me} />
      <p className="mx-auto mt-5 flex max-w-2xl gap-2 text-sm text-muted"><NotebookPen className="size-4 shrink-0 text-brand" />Anyone who can open a page can change it, and can pass its link or PIN on. Do not put passwords in one.</p>
      <RecentPages />
    </div>
  );
}
