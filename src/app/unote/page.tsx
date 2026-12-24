import { NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { RecentPages, StartForm } from "./start";

export const metadata: Metadata = { title: "Unote", description: "Text that follows you to every device, on a short link with a PIN, a private link or a public name. No account needed.", alternates: { canonical: "/unote" } };

export default function UnoteHome() {
  return (
    <div className="container-page pt-6">
      <PageHeader panel title="Same page, every screen" description="Name a page, type or paste, and open it on any other device. Everyone on the page sees the same text as it changes. No account needed." />
      <StartForm />
      <p className="mx-auto mt-5 flex max-w-2xl gap-2 text-sm text-muted"><NotebookPen className="size-4 shrink-0 text-brand" />Anyone who can open a page can change it, and can pass its link or PIN on. Do not put passwords in one.</p>
      <RecentPages />
    </div>
  );
}
