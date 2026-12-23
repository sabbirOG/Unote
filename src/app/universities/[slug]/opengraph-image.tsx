import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { shareImage, shareSize } from "@/lib/share-image";

export const alt = "University notes on NotesforNotes";
export const size = shareSize;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const [university] = await db.select().from(schema.universities).where(eq(schema.universities.slug, (await params).slug));
  return shareImage({ label: "University", title: university ? `${university.name} notes` : "Notes from your university", footer: "Shared by its students, free to read", big: university?.shortName || undefined });
}
