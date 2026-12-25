import { Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { ConfirmAction } from "@/components/confirm";
import { Dialog } from "@/components/dialog";
import { ActionForm, Field, Submit } from "@/components/form";
import { EmptyState, PageHeader } from "@/components/ui";
import { deleteTaxonomy, saveTaxonomy } from "@/server/actions/admin";
import { param } from "@/lib/utils";
import { requireAdmin } from "@/server/auth";
import { getTaxonomy, type Taxonomy } from "@/server/queries";

const TABS = { category: "Categories", subject: "Subjects", course: "Courses", department: "Departments", university: "Universities" } as const;
type Kind = keyof typeof TABS;
type Row = { id: number; name?: string; title?: string; code?: string; shortName?: string; location?: string; departmentId?: number | null; subjectId?: number | null; universityId?: number | null };

function Fields({ kind, row, taxonomy }: { kind: Kind; row?: Row; taxonomy: Taxonomy }) {
  const select = (label: string, name: string, list: Array<{ id: number; name: string }>, value?: number | null) => (
    <Field as="select" label={label} name={name} defaultValue={value ?? ""} optional>
      <option value="">None</option>
      {list.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </Field>
  );
  return (
    <>
      <input type="hidden" name="kind" value={kind} />
      {row && <input type="hidden" name="id" value={row.id} />}
      {kind === "course" ? (
        <>
          <Field label="Course code" name="code" defaultValue={row?.code} required maxLength={20} />
          <Field label="Course title" name="title" defaultValue={row?.title} required maxLength={120} />
          {select("Subject", "subjectId", taxonomy.subjects, row?.subjectId)}
          {select("University", "universityId", taxonomy.universities, row?.universityId)}
        </>
      ) : <Field label="Name" name="name" defaultValue={row?.name} required maxLength={120} />}
      {kind === "university" && (
        <>
          <Field label="Short name" name="shortName" defaultValue={row?.shortName} maxLength={20} optional />
          <Field label="Location" name="location" defaultValue={row?.location} maxLength={80} optional />
        </>
      )}
      {kind === "subject" && select("Department", "departmentId", taxonomy.departments, row?.departmentId)}
      <div className="flex justify-end"><Submit>Save</Submit></div>
    </>
  );
}

export default async function TaxonomyPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireAdmin();
  const tab = param((await searchParams).tab);
  const kind: Kind = Object.hasOwn(TABS, tab) ? (tab as Kind) : "category";
  const taxonomy = await getTaxonomy();
  const rows: Row[] = { category: taxonomy.categories, subject: taxonomy.subjects, course: taxonomy.courses, department: taxonomy.departments, university: taxonomy.universities }[kind];
  const detail = (r: Row) =>
    kind === "course" ? [taxonomy.universities.find((u) => u.id === r.universityId)?.name, taxonomy.subjects.find((s) => s.id === r.subjectId)?.name].filter(Boolean).join(" · ")
    : kind === "subject" ? taxonomy.departments.find((d) => d.id === r.departmentId)?.name
    : kind === "university" ? [r.shortName, r.location].filter(Boolean).join(" · ") : "";

  return (
    <>
      <PageHeader title="Categories and subjects" actions={
        <Dialog key={kind} title={`Add to ${TABS[kind].toLowerCase()}`} triggerClassName="btn btn-primary" trigger={<><Plus className="size-4" />Add</>}>
          <ActionForm action={saveTaxonomy} className="space-y-3" resetOnSuccess><Fields kind={kind} taxonomy={taxonomy} /></ActionForm>
        </Dialog>
      } />
      <nav className="mt-4 flex flex-wrap gap-1" aria-label="Type">
        {Object.entries(TABS).map(([k, label]) => <Link key={k} href={`/admin/taxonomy?tab=${k}`} className={`btn btn-sm ${k === kind ? "btn-dark" : "btn-secondary"}`}>{label}</Link>)}
      </nav>
      <div className="mt-4">
        {!rows.length ? <EmptyState title="Nothing here yet">Use Add to create the first entry.</EmptyState> : (
          <ul className="card divide-y divide-line">
            {rows.map((r) => {
              const label = r.name ?? `${r.code} — ${r.title}`;
              return (
                <li key={`${kind}-${r.id}`} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1"><p className="font-medium">{label}</p>{detail(r) && <p className="text-sm text-muted">{detail(r)}</p>}</div>
                  <Dialog title={`Edit ${label}`} triggerClassName="btn btn-secondary btn-sm" triggerLabel={`Edit ${label}`} trigger={<Pencil className="size-4" />}>
                    <ActionForm action={saveTaxonomy} className="space-y-3"><Fields kind={kind} row={r} taxonomy={taxonomy} /></ActionForm>
                  </Dialog>
                  <ConfirmAction action={deleteTaxonomy} fields={{ kind, id: r.id }} trigger={<Trash2 className="size-4" />} triggerLabel={`Delete ${label}`}
                    title={`Delete ${label}?`} description={kind === "university" ? "Resources keep existing but lose this link. Its courses are deleted." : "Resources keep existing but lose this link."} confirmLabel="Delete" />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
