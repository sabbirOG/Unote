import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { NoteGrid } from "@/components/note-card";
import { EmptyState, PageHeader, Pagination } from "@/components/ui";
import { plural } from "@/lib/utils";
import { getTaxonomy, searchNotes, type NoteFilters } from "@/server/queries";
import { Filters } from "./filters";

export const metadata: Metadata = {
  title: "Library",
  description: "Search academic notes, past papers and summaries by subject, course code, university and semester.",
  alternates: { canonical: "/notes" },
};

export default async function LibraryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const values = Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "string")) as NoteFilters;
  const [taxonomy, result] = await Promise.all([getTaxonomy(), searchNotes(values)]);
  const href = (page: number) => {
    const p = new URLSearchParams(values as Record<string, string>);
    p.delete("notice");
    p.set("page", String(page));
    return `/notes?${p}`;
  };

  return (
    <div className="container-page pt-6">
      <PageHeader panel title={values.q ? `Results for “${values.q}”` : "Browse resources"} description={plural(result.total, "resource")} />
      <div className="mt-6">
        {/* Keyed so fields reset when the URL changes. */}
        <Filters key={JSON.stringify({ ...values, page: undefined })} values={values} taxonomy={taxonomy} sort={result.sort}>
          {result.items.length ? (
            <NoteGrid notes={result.items} className="sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" />
          ) : (
            <EmptyState icon={<SearchX className="size-5" />} title="Nothing matches yet"
              action={<div className="flex flex-wrap justify-center gap-2"><Link href="/notes" className="btn btn-secondary">Clear filters</Link><Link href="/upload" className="btn btn-primary">Upload the first one</Link></div>}>
              Try a shorter search, a course code, or remove a filter.
            </EmptyState>
          )}
          <Pagination page={result.page} pages={result.pages} href={href} />
        </Filters>
      </div>
    </div>
  );
}
