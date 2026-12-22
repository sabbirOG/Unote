"use client";

import { Landmark, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { cn, plural } from "@/lib/utils";

type University = { id: number; name: string; shortName: string; slug: string; location: string; count: number };

const FIRST = 24;

export function UniversityList({ universities, mine }: { universities: University[]; mine: number | null }) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const q = query.trim().toLowerCase();
  const list = universities
    .filter((u) => !q || `${u.name} ${u.shortName} ${u.location}`.toLowerCase().includes(q))
    .sort((a, b) => Number(b.id === mine) - Number(a.id === mine));
  const shown = all || q ? list : list.slice(0, FIRST);
  return (
    <>
      <div className="relative mx-auto -mt-6 max-w-2xl">
        <Search className="pointer-events-none absolute top-1/2 left-5 size-5 -translate-y-1/2 text-muted" aria-hidden />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, short name or district" aria-label="Find a university"
          className="h-14 w-full rounded-full bg-surface pr-5 pl-13 shadow-lg outline-none focus:outline-2 focus:outline-ink" />
      </div>
      <p role="status" className="mt-5 text-center text-sm text-muted">{list.length ? plural(list.length, "university", "universities") : "No university matches that."}</p>
      <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {shown.map((u) => (
          <li key={u.slug}>
            <Link href={`/universities/${u.slug}`} className={cn("card flex h-full items-start gap-4 p-5 transition-colors hover:border-marker", u.id === mine && "border-marker bg-brand-soft")}>
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft text-brand"><Landmark className="size-5" /></span>
              <span className="min-w-0">
                <span className="block font-semibold">{u.name}</span>
                <span className="block text-sm text-muted">{[u.id === mine && "Your university", u.shortName, u.location, plural(u.count, "note")].filter(Boolean).join(" · ")}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {shown.length < list.length && <div className="mt-6 text-center"><button type="button" className="btn btn-secondary" onClick={() => setAll(true)}>Show all {list.length}</button></div>}
    </>
  );
}
