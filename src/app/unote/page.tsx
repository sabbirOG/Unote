import { ArrowRight, NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { openShare } from "./open";

export const metadata: Metadata = { title: "Unote", description: "A shared page of text at any address you choose. No account needed.", alternates: { canonical: "/unote" } };

export default function UnoteHome() {
  return (
    <div className="container-page pt-6">
      <PageHeader panel title="Same page, every screen" description="Pick an address, type or paste, and open it on any other device. Everyone on the page sees the same text as it changes. No account needed." />
      <form action={openShare} className="card relative mx-auto -mt-6 max-w-2xl p-5 shadow-lg">
        <label htmlFor="name" className="label">Page name</label>
        <div className="flex flex-wrap gap-2">
          <div className="flex min-w-0 flex-1 items-center rounded-full border border-line bg-surface pl-4 focus-within:border-brand">
            <span className="text-sm text-muted">/unote/</span>
            <input id="name" name="name" className="min-w-0 flex-1 bg-transparent py-2.5 pr-3 outline-none" placeholder="study-group" maxLength={49} autoComplete="off" />
          </div>
          <button className="btn btn-primary">Open page<ArrowRight className="size-4" /></button>
        </div>
        <p className="mt-2 text-xs text-muted">Leave empty for a random, hard-to-guess name.</p>
      </form>
      <p className="mx-auto mt-5 flex max-w-2xl gap-2 text-sm text-muted"><NotebookPen className="size-4 shrink-0 text-brand" />Anyone with the address can read and edit a page. Do not put passwords or personal information in one.</p>
    </div>
  );
}
