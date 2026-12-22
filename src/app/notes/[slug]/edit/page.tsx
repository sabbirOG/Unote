import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NoteForm } from "@/components/note-form";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/server/auth";
import { getNoteBySlug, getTaxonomy } from "@/server/queries";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Edit resource", robots: { index: false } };

export default async function EditPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await requireUser(`/notes/${slug}/edit`);
  const row = await getNoteBySlug(slug);
  if (!row || (row.note.ownerId !== user.id && user.role !== "admin")) notFound();
  const [taxonomy, settings] = await Promise.all([getTaxonomy(), getSettings()]);
  const n = row.note;
  return (
    <div className="container-page max-w-3xl py-8">
      <PageHeader eyebrow="Edit" title={n.title} description={user.role === "admin" || settings.autoApprove ? undefined : "Saving sends the resource back for review."} />
      <div className="mt-6">
        <NoteForm taxonomy={taxonomy} maxMb={settings.maxUploadMb} note={{
          id: n.id, title: n.title, description: n.description, keywords: n.keywords, courseCode: n.courseCode,
          subjectId: n.subjectId, categoryId: n.categoryId, departmentId: n.departmentId, universityId: n.universityId, semester: n.semester,
        }} />
      </div>
    </div>
  );
}
