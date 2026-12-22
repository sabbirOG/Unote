import type { Metadata } from "next";
import { NoteForm } from "@/components/note-form";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/server/auth";
import { getTaxonomy } from "@/server/queries";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Upload a resource", robots: { index: false } };

export default async function UploadPage() {
  const user = await requireUser("/upload");
  const [taxonomy, settings] = await Promise.all([getTaxonomy(), getSettings()]);
  const review = !settings.autoApprove && user.role !== "admin";
  return (
    <div className="container-page max-w-3xl py-8">
      <PageHeader eyebrow="Contribute" title="Upload a resource" description={review ? "A moderator reviews each upload before it appears in the library." : "Your upload is published immediately."} />
      <div className="mt-6"><NoteForm taxonomy={taxonomy} maxMb={settings.maxUploadMb} /></div>
    </div>
  );
}
