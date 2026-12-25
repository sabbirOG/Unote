"use client";

import { Loader2, Search, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { UniversityField } from "@/components/university-field";
import { FILE_TYPES, SEMESTERS, SORTS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { NoteFilters, Taxonomy } from "@/server/queries";

export function Filters({ values, taxonomy, sort, children }: {
  values: NoteFilters; taxonomy: Taxonomy; sort: string; children: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  /** `picked` is set when the person chose the order. Until then it follows from whether there are words to search for. */
  function apply(form: HTMLFormElement, picked = Boolean(values.sort)) {
    const params = new URLSearchParams();
    for (const [k, v] of new FormData(form)) if (typeof v === "string" && v.trim()) params.set(k, v.trim());
    if (!picked || (params.get("sort") === "relevance" && !params.has("q"))) params.delete("sort");
    start(() => router.push(`/notes${params.size ? `?${params}` : ""}`, { scroll: false }));
  }

  type Options = Array<[string, string]>;
  const toOptions = (list: Options) => list.map(([v, l]) => <option key={v} value={v}>{l}</option>);
  const select = (name: keyof NoteFilters, label: string, options: Options, grouped?: { label: string; options: Options }) => (
    <div>
      <label htmlFor={`f-${name}`} className="label">{label}</label>
      <select id={`f-${name}`} name={name} className="field" defaultValue={values[name] ?? ""}
        onChange={(e) => apply(e.currentTarget.form!)}>
        <option value="">All</option>
        {grouped
          ? <><optgroup label={grouped.label}>{toOptions(grouped.options)}</optgroup><optgroup label="Other departments">{toOptions(options)}</optgroup></>
          : toOptions(options)}
      </select>
    </div>
  );
  // With a university chosen, its own departments come first. The rest stay available, as our list may be incomplete.
  const university = taxonomy.universities.find((u) => u.slug === values.university);
  const theirs = new Set(taxonomy.universityDepartments.filter((l) => l.universityId === university?.id).map((l) => l.departmentId));
  const departmentOptions = (mine: boolean): Options => taxonomy.departments.filter((d) => theirs.has(d.id) === mine).map((d) => [d.slug, d.name]);
  // Notes can carry a code that is not in the course list.
  const courseCodes = [...new Set([...(values.course ? [values.course] : []), ...taxonomy.courses.map((c) => c.code)])];
  const active = ["university", "department", "subject", "course", "semester", "category", "type"].filter((k) => values[k as keyof NoteFilters]).length;

  return (
    <form ref={formRef} action="/notes" onSubmit={(e) => { e.preventDefault(); apply(e.currentTarget); }}
      className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]" role="search">
      <div className="flex flex-wrap gap-2 lg:col-span-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" name="q" defaultValue={values.q} className="field pl-9" placeholder="Title, subject, course code, university or keyword" aria-label="Search resources" maxLength={100} />
        </div>
        <button className="btn btn-primary" disabled={pending}>{pending && <Loader2 className="size-4 animate-spin" />}Search</button>
      </div>
      <aside>
        <button type="button" className="btn btn-secondary w-full lg:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>
          <SlidersHorizontal className="size-4" />Filters{active > 0 && ` (${active})`}
        </button>
        <div className={cn("mt-3 space-y-3 lg:mt-0 lg:block", !open && "hidden")}>
          <UniversityField name="university" universities={taxonomy.universities} defaultValue={university?.id} placeholder="All universities"
            values={Object.fromEntries(taxonomy.universities.map((u) => [u.id, u.slug]))} onChange={() => apply(formRef.current!)} />
          {theirs.size > 0
            ? select("department", "Department", departmentOptions(false), { label: `At ${university!.shortName || university!.name}`, options: departmentOptions(true) })
            : select("department", "Department", departmentOptions(false))}
          {select("subject", "Subject", taxonomy.subjects.map((s) => [s.slug, s.name]))}
          {select("course", "Course code", courseCodes.map((c) => [c, c]))}
          {select("semester", "Semester", SEMESTERS.map((s) => [String(s), `Semester ${s}`]))}
          {select("category", "Category", taxonomy.categories.map((c) => [c.slug, c.name]))}
          {select("type", "File type", Object.entries(FILE_TYPES).map(([k, v]) => [k, `${v.label} (.${k})`]))}
          {(active > 0 || values.q) && <Link href="/notes" className="link inline-block text-sm">Clear all</Link>}
        </div>
      </aside>
      <div className={cn("min-w-0 transition-opacity", pending && "opacity-50")} aria-busy={pending}>
        <div className="mb-4 flex items-center justify-end gap-2">
          <label htmlFor="f-sort" className="text-sm text-muted">Sort by</label>
          <select id="f-sort" name="sort" className="field w-auto py-1.5" value={sort} onChange={(e) => {
            apply(e.currentTarget.form!, true);
          }}>
            {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k} disabled={k === "relevance" && !values.q}>{v}</option>)}
          </select>
        </div>
        {children}
      </div>
    </form>
  );
}
