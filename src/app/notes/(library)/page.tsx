import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { NoteGrid } from "@/components/note-card";
import { EmptyState, PageHeader, Pagination } from "@/components/ui";
import { pageMeta } from "@/lib/seo";
import { plural } from "@/lib/utils";
import { getTaxonomy, searchNotes, type NoteFilters } from "@/server/queries";
import { Filters } from "./filters";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { page, notice: _notice, ...filters } = await searchParams;
  const number = Math.max(1, Math.floor(Number(page)) || 1);
  const filtered = Object.values(filters).some(Boolean);
  const meta = pageMeta({
    title: `Lecture notes and past papers${number > 1 ? ` — page ${number}` : ""}`,
    description: "Search free lecture notes, past papers and summaries by subject, course code, university and semester. Preview before you download.",
    path: number > 1 ? `/notes?page=${number}` : "/notes",
    index: !filtered,
  });
  // Filtered lists repeat what the subject, course and university pages already show.
  return filtered ? { ...meta, alternates: undefined } : meta;
}

export default async function LibraryPage({ searchParams }: Props) {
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
