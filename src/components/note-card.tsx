import { Download, Heart, Star } from "lucide-react";
import Link from "next/link";
import { FILE_TYPES } from "@/lib/constants";
import { cn, formatCount } from "@/lib/utils";
import type { NoteCardData } from "@/server/queries";
import { StatusBadge } from "./ui";

const SPINES = ["#2b3fce", "#16171d", "#c2410c", "#1d6b45", "#7c3a8c", "#0f6e80"];
export const spineColor = (seed: string) => SPINES[[...seed].reduce((a, c) => a + c.charCodeAt(0), 0) % SPINES.length];

/** A generated "first page" cover, so every resource has a consistent identity without thumbnails. */
export function Cover({ note, className }: { note: Pick<NoteCardData, "title" | "courseCode" | "subject" | "fileExt">; className?: string }) {
  return (
    <div aria-hidden className={cn("relative overflow-hidden bg-sunken px-6 pt-5", className)}>
      <div className="ruled relative h-full rounded-t-md border border-b-0 border-line bg-surface px-4 pt-3 shadow-sm transition-transform duration-200 group-hover:-translate-y-1">
        <span className="absolute inset-y-0 left-0 w-1 rounded-tl-md" style={{ background: spineColor(note.subject ?? note.title) }} />
        <p className="truncate text-[0.6875rem] font-bold tracking-widest text-muted uppercase">{note.courseCode || note.subject || "Resource"}</p>
        <p className="mt-1.5 line-clamp-3 font-display text-base leading-[1.75rem] font-semibold">{note.title}</p>
      </div>
      <span className="absolute top-3 right-3 rounded bg-ink px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wider text-white uppercase">{note.fileExt}</span>
    </div>
  );
}

export function NoteCard({ note, showStatus }: { note: NoteCardData; showStatus?: boolean }) {
  const rating = note.ratingCount ? note.ratingSum / note.ratingCount : null;
  return (
    <article className="card group relative flex flex-col overflow-hidden transition-shadow hover:shadow-[0_10px_30px_-12px_rgb(22_23_29/0.18)]">
      <Cover note={note} className="h-36" />
      <div className="flex flex-1 flex-col border-t border-line p-4">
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
        <div className="mt-auto flex items-center gap-4 pt-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1" title="Rating">
            <Star className={cn("size-3.5", rating !== null && "fill-marker text-marker")} aria-hidden />
            {rating ? rating.toFixed(1) : "New"}
          </span>
          <span className="inline-flex items-center gap-1" title="Downloads"><Download className="size-3.5" aria-hidden />{formatCount(note.downloadCount)}<span className="sr-only"> downloads</span></span>
          <span className="inline-flex items-center gap-1" title="Appreciations"><Heart className="size-3.5" aria-hidden />{formatCount(note.likeCount)}<span className="sr-only"> likes</span></span>
          <span className="ml-auto">{FILE_TYPES[note.fileExt]?.label}</span>
        </div>
      </div>
    </article>
  );
}

export function NoteGrid({ notes, showStatus, className }: { notes: NoteCardData[]; showStatus?: boolean; className?: string }) {
  return (
    <div className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4", className)}>
      {notes.map((n) => <NoteCard key={n.id} note={n} showStatus={showStatus} />)}
    </div>
  );
}
