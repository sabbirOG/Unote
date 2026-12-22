import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/ui";
import { getUser } from "@/server/auth";
import { universityCounts } from "@/server/queries";
import { UniversityList } from "./list";

export const metadata: Metadata = { title: "Universities", description: "Find notes shared by students of your university.", alternates: { canonical: "/universities" } };

export default async function UniversitiesPage() {
  const [list, user] = await Promise.all([universityCounts(), getUser()]);
  return (
    <div className="container-page pt-6">
      <PageHeader panel title="Find your university" description="Notes are kept under the university of the student who shared them." />
      {list.length ? <UniversityList universities={list} mine={user?.universityId ?? null} />
        : <div className="mt-6"><EmptyState title="No universities yet">An administrator has not added any.</EmptyState></div>}
    </div>
  );
}
