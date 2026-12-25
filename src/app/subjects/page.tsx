import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/ui";
import { pageMeta } from "@/lib/seo";
import { departmentCounts, subjectCounts } from "@/server/queries";

export const metadata: Metadata = pageMeta({ title: "Notes by subject and department", description: "Browse free university notes by subject: computer science, electrical engineering, business, mathematics, physics and more.", path: "/subjects" });

export default async function SubjectsPage() {
  const [departments, subjects] = await Promise.all([departmentCounts(), subjectCounts()]);
  const groups = [...departments, { id: null, name: "Other subjects", slug: "", count: 0 }]
    .map((d) => ({ ...d, subjects: subjects.filter((s) => s.departmentId === d.id).sort((a, b) => a.name.localeCompare(b.name)) }))
    .filter((d) => d.subjects.length);
  return (
    <div className="container-page pt-6">
      <PageHeader panel title="Subjects by department" description="Pick a subject to see every approved resource in it." />
      {!groups.length && <div className="mt-6"><EmptyState title="No subjects yet">An administrator has not added any subjects.</EmptyState></div>}
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {groups.map((d) => (
          <section key={d.name} className="card p-5">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-xl font-semibold">{d.name}</h2>
              {d.slug && <Link href={`/notes?department=${d.slug}`} className="link text-sm">{d.count} in department</Link>}
            </div>
            <ul className="mt-3 flex flex-wrap gap-2">
              {d.subjects.map((s) => (
                <li key={s.slug} className="min-w-0"><Link href={`/subjects/${s.slug}`} className="btn btn-secondary btn-sm max-w-full font-medium"><span className="truncate">{s.name}</span><span className="text-muted">{s.count}</span></Link></li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
