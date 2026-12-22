import { ArrowRight, NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { openPad } from "./open";

export const metadata: Metadata = { title: "Quick pads", description: "A shared page of text at any address you choose. No account needed.", alternates: { canonical: "/pad" } };

export default function PadHome() {
  return (
    <div className="container-page max-w-2xl py-12">
      <PageHeader eyebrow="Quick pads" title="Write here, open it anywhere" description="A pad is a page of text at an address you choose. It saves as you type. No account needed." />
      <form action={openPad} className="card ruled mt-8 p-5">
        <label htmlFor="name" className="label">Pad name</label>
        <div className="flex flex-wrap gap-2">
          <div className="flex min-w-0 flex-1 items-center rounded-lg border border-line bg-surface pl-3 focus-within:border-brand">
            <span className="text-sm text-muted">/pad/</span>
            <input id="name" name="name" className="min-w-0 flex-1 bg-transparent py-2.5 pr-3 outline-none" placeholder="study-group" maxLength={49} autoComplete="off" />
          </div>
          <button className="btn btn-primary">Open pad<ArrowRight className="size-4" /></button>
        </div>
        <p className="mt-2 text-xs text-muted">Leave empty for a random, hard-to-guess name.</p>
      </form>
      <p className="mt-5 flex gap-2 text-sm text-muted"><NotebookPen className="size-4 shrink-0 text-brand" />Anyone with the address can read and edit a pad. Do not put passwords or personal information in one.</p>
    </div>
  );
}
