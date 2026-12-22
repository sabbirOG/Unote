import { ArrowRight, NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { openShare } from "./open";

export const metadata: Metadata = { title: "SameShare", description: "A shared page of text at any address you choose. No account needed.", alternates: { canonical: "/sameshare" } };

export default function SameShareHome() {
  return (
    <div className="container-page max-w-2xl py-12">
      <PageHeader eyebrow="SameShare" title="Same page, every screen" description="Pick an address, type or paste, and open it on any other device. Everyone on the page sees the same text as it changes. No account needed." />
      <form action={openShare} className="card ruled mt-8 p-5">
        <label htmlFor="name" className="label">Page name</label>
        <div className="flex flex-wrap gap-2">
          <div className="flex min-w-0 flex-1 items-center rounded-lg border border-line bg-surface pl-3 focus-within:border-brand">
            <span className="text-sm text-muted">/sameshare/</span>
            <input id="name" name="name" className="min-w-0 flex-1 bg-transparent py-2.5 pr-3 outline-none" placeholder="study-group" maxLength={49} autoComplete="off" />
          </div>
          <button className="btn btn-primary">Open page<ArrowRight className="size-4" /></button>
        </div>
        <p className="mt-2 text-xs text-muted">Leave empty for a random, hard-to-guess name.</p>
      </form>
      <p className="mt-5 flex gap-2 text-sm text-muted"><NotebookPen className="size-4 shrink-0 text-brand" />Anyone with the address can read and edit a page. Do not put passwords or personal information in one.</p>
    </div>
  );
}
