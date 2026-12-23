import { shareImage, shareSize } from "@/lib/share-image";
import { getNoteBySlug } from "@/server/queries";

export const alt = "A note on NotesforNotes";
export const size = shareSize;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const row = await getNoteBySlug((await params).slug);
  // Notes still waiting for review stay private, even in a preview picture.
  if (!row || row.note.status !== "approved") return shareImage({ label: "Notes", title: "Good notes deserve a second reader.", footer: "Free lecture notes" });
  return shareImage({
    label: row.category?.name ?? "Notes",
    title: row.note.title,
    footer: [row.subject?.name, row.university?.shortName].filter(Boolean).join(" · "),
    big: row.note.courseCode || undefined,
  });
}
