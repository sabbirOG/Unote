import { Download, ArrowBigUp, Star } from "lucide-react";
import Link from "next/link";
import { FILE_TYPES } from "@/lib/constants";
import { cn, formatCount } from "@/lib/utils";
import type { NoteCardData } from "@/server/queries";
import { StatusBadge } from "./ui";

/** Every resource gets the same warm cover, told apart by its course code running off the bottom. */
export function Cover({ note, className }: { note: Pick<NoteCardData, "courseCode" | "subject" | "fileExt">; className?: string }) {
  return (
    <div aria-hidden className={cn("relative overflow-hidden bg-linear-to-b from-[#ffe795] to-[#ffd96a]", className)}>
      <p className="absolute -bottom-3 left-4 text-6xl leading-none font-extrabold tracking-tighter whitespace-nowrap text-honey transition-transform duration-200 group-hover:-translate-y-1.5">{note.courseCode || note.subject || "Notes"}</p>
      <span className="absolute top-3 right-3 rounded-full bg-ink px-2 py-0.5 text-[0.625rem] font-bold tracking-wider text-white uppercase">{note.fileExt}</span>
    </div>
  );
}

export function NoteCard({ note, showStatus }: { note: NoteCardData; showStatus?: boolean }) {
  const rating = note.ratingCount ? note.ratingSum / note.ratingCount : null;
  return (
    <article className="card group relative flex flex-col overflow-hidden transition-shadow hover:shadow-[0_10px_30px_-12px_rgb(22_23_29/0.18)]">
      <Cover note={note} className="h-28" />
      <div className="flex flex-1 flex-col p-5">
        <div className="flex flex-wrap gap-1.5">
          {showStatus && <StatusBadge status={note.status} />}
          {note.category && <span className="chip">{note.category}</span>}
          {note.university && <span className="chip">{note.university}</span>}
          {note.semester && <span className="chip">Sem {note.semester}</span>}
        </div>
        <h3 className="mt-2.5 line-clamp-2 font-sans text-[0.9375rem] leading-snug font-semibold tracking-normal">
          <Link href={`/notes/${note.slug}`} className="after:absolute after:inset-0 group-hover:text-brand">{note.title}</Link>
        </h3>
        <p className="mt-1 truncate text-xs text-muted">{note.subject ?? "General"} · {note.author}</p>
        {note.people.length > 0 && (
          <p className="mt-1 truncate text-xs text-muted">
            With {note.people.slice(0, 3).map((p, i) => (
              <span key={p.username ?? p.name}>{i > 0 && ", "}{p.username
                // Above the link that covers the whole card.
                ? <Link href={`/u/${p.username}`} className="relative z-10 font-semibold text-ink hover:text-brand hover:underline">{p.name}</Link>
                : p.name}</span>
            ))}{note.people.length > 3 && ` +${note.people.length - 3}`}
          </p>
        )}
        <div className="mt-auto flex items-center gap-4 pt-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1" title="Rating">
            <Star className={cn("size-3.5", rating !== null && "fill-marker text-marker")} aria-hidden />
            {rating ? rating.toFixed(1) : "New"}
          </span>
          <span className="inline-flex items-center gap-1" title="Downloads"><Download className="size-3.5" aria-hidden />{formatCount(note.downloadCount)}<span className="sr-only"> downloads</span></span>
          <span className="inline-flex items-center gap-1" title="Upvotes"><ArrowBigUp className="size-3.5" aria-hidden />{formatCount(note.likeCount)}<span className="sr-only"> upvotes</span></span>
          <span className="ml-auto">{FILE_TYPES[note.fileExt]?.label}</span>
        </div>
      </div>
    </article>
  );
}

export function NoteGrid({ notes, showStatus, className }: { notes: NoteCardData[]; showStatus?: boolean; className?: string }) {
  return (
    <div className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-3", className)}>
      {notes.map((n) => <NoteCard key={n.id} note={n} showStatus={showStatus} />)}
    </div>
  );
}
