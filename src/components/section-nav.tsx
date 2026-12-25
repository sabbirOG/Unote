"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useDisclosure } from "./nav";

type Item = { href: string; label: string; icon: ReactNode; badge?: number };

const Badge = ({ n }: { n: number }) => <span className="ml-auto rounded-full bg-marker px-1.5 text-xs leading-5 font-bold text-ink tabular-nums">{n}</span>;

/** A list down the side on wide screens; one drop-down naming the open page on narrower ones. */
export function SectionNav({ items, label }: { items: Item[]; label: string }) {
  const path = usePathname();
  const { open, setOpen, ref } = useDisclosure();
  const here = items.find((i) => i.href === path);
  const waiting = items.reduce((sum, i) => sum + (i.badge ?? 0), 0);
  return (
    <div ref={ref} className="relative sm:max-w-sm lg:max-w-none">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="card flex min-h-12 w-full items-center gap-2.5 px-4 text-left text-sm transition-colors hover:border-ink/25 lg:hidden [&>svg]:size-[1.125rem] [&>svg]:shrink-0">
        {here?.icon}
        <span className="flex min-w-0"><span className="truncate text-muted">{label}</span>{here && <> <span className="mx-2 text-muted/60" aria-hidden>/</span> <strong className="shrink-0 font-semibold">{here.label}</strong></>}</span>
        {waiting > 0 && <Badge n={waiting} />}
        <ChevronDown className={cn("text-muted transition-transform", !waiting && "ml-auto", open && "rotate-180")} aria-hidden />
      </button>
      <nav aria-label={label}
        className={cn("max-lg:absolute max-lg:inset-x-0 max-lg:top-full max-lg:z-30 max-lg:mt-2 max-lg:rounded-2xl max-lg:border max-lg:border-line max-lg:bg-surface max-lg:p-1.5 max-lg:shadow-xl lg:flex lg:flex-col lg:gap-1", open ? "rise" : "max-lg:hidden")}>
        {items.map((i) => (
          <Link key={i.href} href={i.href} aria-current={path === i.href ? "page" : undefined} onClick={() => setOpen(false)}
            className={cn("flex items-center gap-3 px-3 py-2.5 text-sm font-medium max-lg:rounded-xl lg:rounded-full lg:px-4 lg:py-2 [&>svg]:size-[1.125rem] [&>svg]:shrink-0 lg:[&>svg]:hidden", path === i.href ? "bg-ink text-white" : "text-ink hover:bg-sunken lg:text-muted lg:hover:text-ink")}>
            {i.icon}
            {i.label}
            {Boolean(i.badge) && <Badge n={i.badge!} />}
          </Link>
        ))}
      </nav>
    </div>
  );
}
