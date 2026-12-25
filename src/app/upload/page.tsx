import type { Metadata } from "next";
import { NoteForm } from "@/components/note-form";
import { PageHeader } from "@/components/ui";
import { requireVerified } from "@/server/auth";
import { getTaxonomy } from "@/server/queries";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Upload a resource", robots: { index: false } };

export default async function UploadPage() {
  const user = await requireVerified("/upload");
  const [taxonomy, settings] = await Promise.all([getTaxonomy(), getSettings()]);
  const review = !settings.autoApprove && user.role !== "admin";
  const university = user.role === "admin" ? undefined : taxonomy.universities.find((u) => u.id === user.universityId)?.name;
  return (
    <div className="container-page pt-6">
      <PageHeader panel title="Upload a resource" description={review ? "A moderator reviews each upload before it appears in the library." : "Your upload is published immediately."} />
      <div className="mx-auto mt-6 max-w-3xl"><NoteForm taxonomy={taxonomy} maxMb={settings.maxUploadMb} university={university} /></div>
    </div>
  );
}
