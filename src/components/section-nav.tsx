"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function SectionNav({ items, label }: { items: Array<{ href: string; label: string; badge?: number }>; label: string }) {
  const path = usePathname();
  return (
    <nav aria-label={label} className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:px-0">
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={path === i.href ? "page" : undefined}
          className={cn("flex shrink-0 items-center justify-between gap-2 rounded-full px-4 py-2 text-sm font-medium", path === i.href ? "bg-ink text-white" : "text-muted hover:bg-sunken hover:text-ink")}>
          {i.label}
          {Boolean(i.badge) && <span className="rounded-full bg-marker px-1.5 text-xs font-bold text-ink">{i.badge}</span>}
        </Link>
      ))}
    </nav>
  );
}
