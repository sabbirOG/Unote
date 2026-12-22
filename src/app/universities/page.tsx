import { Landmark } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/ui";
import { plural } from "@/lib/utils";
import { universityCounts } from "@/server/queries";

export const metadata: Metadata = { title: "Universities", alternates: { canonical: "/universities" } };

export default async function UniversitiesPage() {
  const list = await universityCounts();
  return (
    <div className="container-page py-8">
      <PageHeader eyebrow="Browse" title="Universities" description="Resources grouped by where they were written." />
      {!list.length && <div className="mt-6"><EmptyState title="No universities yet">An administrator has not added any.</EmptyState></div>}
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((u) => (
          <li key={u.slug}>
            <Link href={`/notes?university=${u.slug}`} className="card flex h-full items-start gap-4 p-5 transition-colors hover:border-brand/40">
              <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand"><Landmark className="size-5" /></span>
              <span>
                <span className="block font-semibold">{u.name}</span>
                <span className="block text-sm text-muted">{[u.location, plural(u.count, "resource")].filter(Boolean).join(" · ")}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
