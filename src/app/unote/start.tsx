"use client";

import { ArrowRight, Globe, Lock, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { pageName } from "@/lib/unote";
import { cn } from "@/lib/utils";
import { openShare } from "./open";
import { forgetPage, recentPages } from "./recent";

const CHOICES = [
  { value: "private", icon: Lock, title: "Private link", text: "Only people you give the link to can open it. Nobody can guess it." },
  { value: "public", icon: Globe, title: "Public name", text: "Easy to type on another device, but anyone who guesses the name can read and change it." },
] as const;

export function StartForm() {
  const [access, setAccess] = useState<"private" | "public">("private");
  return (
    <form action={openShare} className="card relative mx-auto -mt-6 max-w-2xl p-5 shadow-lg">
      <label htmlFor="name" className="label">Page name</label>
      <div className="flex flex-wrap gap-2">
        <div className="flex min-w-0 flex-1 items-center rounded-full border border-line bg-surface pl-4 focus-within:border-brand">
          <span className="text-sm text-muted">/unote/</span>
          <input id="name" name="name" className="min-w-0 flex-1 bg-transparent py-2.5 outline-none" placeholder="study-group" maxLength={49} autoComplete="off"
            required={access === "public"} minLength={access === "public" ? 2 : undefined} />
          {access === "private" && <span className="pr-4 text-sm text-muted" aria-hidden>--••••••</span>}
        </div>
        <button className="btn btn-primary">Open page<ArrowRight className="size-4" /></button>
      </div>
      <fieldset className="mt-4 grid gap-2 sm:grid-cols-2">
        <legend className="sr-only">Who can open it</legend>
        {CHOICES.map(({ value, icon: Icon, title, text }) => (
          <label key={value} className={cn("cursor-pointer rounded-2xl border p-4 has-focus-visible:outline-2", access === value ? "border-ink bg-brand-soft" : "border-line hover:border-ink/30")}>
            <input type="radio" name="access" value={value} checked={access === value} onChange={() => setAccess(value)} className="sr-only" />
            <span className="flex items-center gap-2 font-semibold"><Icon className="size-4" aria-hidden />{title}</span>
            <span className="mt-1 block text-sm text-muted">{text}</span>
          </label>
        ))}
      </fieldset>
    </form>
  );
}

/** Private pages opened on this device. Without the link there is no other way back to them. */
export function RecentPages() {
  const [pages, setPages] = useState<string[]>([]);
  useEffect(() => setPages(recentPages()), []);
  if (!pages.length) return null;
  return (
    <section className="mx-auto mt-8 max-w-2xl">
      <h2 className="text-xl font-semibold">Your private pages on this device</h2>
      <ul className="card mt-3 divide-y divide-line">
        {pages.map((slug) => (
          <li key={slug} className="flex items-center gap-2 py-1 pr-2 pl-4">
            <Link href={`/unote/${slug}`} className="flex min-w-0 flex-1 items-center gap-2.5 py-2 font-medium hover:text-brand"><Lock className="size-4 shrink-0 text-muted" aria-hidden /><span className="truncate">{pageName(slug)}</span><span className="text-xs text-muted">…{slug.slice(-4)}</span></Link>
            <button type="button" className="btn btn-ghost btn-sm px-2" aria-label={`Forget ${pageName(slug)}`} title="Remove from this list. The page itself stays." onClick={() => setPages(forgetPage(slug))}><X className="size-4" /></button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">This list is kept only in this browser. On a shared computer, remove the pages when you finish.</p>
    </section>
  );
}
