"use client";

import { ArrowRight, Lock, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ActionForm, Field, Submit } from "@/components/form";
import { isPrivate, pageName, PIN_FIELD } from "@/lib/unote";
import { cn } from "@/lib/utils";
import { openShare } from "./open";
import { forgetPage, recentPages } from "./recent";

export function StartForm({ raised }: { raised: boolean }) {
  return (
    <ActionForm action={openShare} className={cn("card relative mx-auto max-w-2xl p-5 shadow-lg", raised && "-mt-6")}>
      <label htmlFor="name" className="label">Page name</label>
      <div className="flex items-center rounded-full border border-line bg-surface pl-4 focus-within:border-brand">
        <span className="text-sm text-muted">/unote/</span>
        <input id="name" name="name" className="min-w-0 flex-1 bg-transparent py-2.5 pr-4 outline-none" placeholder="study-group" minLength={2} maxLength={49} required autoComplete="off" />
      </div>
      <Field className="mt-4" label="6-digit PIN" name="pin" {...PIN_FIELD} hint="New page: choose a PIN and write it down. Existing page: enter its PIN." />
      <Submit className="btn btn-primary mt-4 w-full sm:w-auto">Open page<ArrowRight className="size-4" /></Submit>
    </ActionForm>
  );
}

/** Pages opened on this device, so nobody has to remember every name. */
export function RecentPages() {
  const [pages, setPages] = useState<string[]>([]);
  useEffect(() => setPages(recentPages()), []);
  if (!pages.length) return null;
  return (
    <section className="mx-auto mt-8 max-w-2xl">
      <h2 className="text-xl font-semibold">Your pages on this device</h2>
      <ul className="card mt-3 divide-y divide-line">
        {pages.map((slug) => (
          <li key={slug} className="flex items-center gap-2 py-1 pr-2 pl-4">
            <Link href={`/unote/${slug}`} className="flex min-w-0 flex-1 items-center gap-2.5 py-2 font-medium hover:text-brand"><Lock className="size-4 shrink-0 text-muted" aria-hidden /><span className="truncate">{pageName(slug)}</span><span className="text-xs text-muted">{isPrivate(slug) ? `…${slug.slice(-4)}` : "PIN"}</span></Link>
            <button type="button" className="btn btn-ghost btn-sm px-2" aria-label={`Forget ${pageName(slug)}`} title="Remove from this list. The page itself stays." onClick={() => setPages(forgetPage(slug))}><X className="size-4" /></button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">This list is kept only in this browser. On a shared computer, remove the pages when you finish.</p>
    </section>
  );
}
