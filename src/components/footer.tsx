import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { HomeOnly } from "./home-only";

const links = [
  ["/notes", "Library"], ["/upload", "Upload"], ["/notebook", "Notebook"], ["/unote", "Unote"], ["/subjects", "Subjects"], ["/universities", "Universities"],
  ["/dashboard", "Dashboard"], ["/guidelines", "Guidelines"], ["/about", "About"], ["/terms", "Terms"], ["/privacy", "Privacy"],
] as const;

export function Footer() {
  return (
    <footer className="container-page mt-20 pb-6">
      {/* Everywhere else, the links are enough. */}
      <HomeOnly>
        <div className="panel overflow-hidden text-center">
          <div className="px-4 pt-16 sm:pt-28">
            <p className="font-display text-4xl font-semibold tracking-tight text-balance sm:text-6xl">Write it once. Help everyone.</p>
            <p className="mx-auto mt-5 max-w-2xl text-balance text-muted sm:text-lg">Take your notes here. Keep them, or share them with every student.</p>
            <Link href="/notebook/new" className="btn btn-dark mt-8 min-h-14 rounded-full px-7 text-base shadow-lg">Start writing, free<ArrowRight className="size-4" /></Link>
            <ul className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-muted">
              {["No card needed", "Pen, finger or keyboard", "Download any time"].map((t) => <li key={t} className="flex items-center gap-1.5"><Check className="size-3.5" aria-hidden />{t}</li>)}
            </ul>
          </div>
          {/* The name, huge and faint, running off the bottom of the panel. */}
          <svg viewBox="0 0 1000 135" className="mx-auto mt-12 block w-[94%] sm:mt-24" aria-hidden="true">
            <text x="0" y="146" textLength="1000" lengthAdjust="spacingAndGlyphs" fontSize="180" fontWeight="800" letterSpacing="-6" fill="var(--color-honey)">
              Notes<tspan fill="#f59300">for</tspan>Notes
            </text>
          </svg>
        </div>
      </HomeOnly>
      <nav aria-label="Footer" className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2">
        {links.map(([href, label]) => <Link key={href} href={href} className="text-sm text-muted hover:text-ink">{label}</Link>)}
      </nav>
      <p className="mt-4 text-center text-xs text-muted">© {new Date().getFullYear()} NotesforNotes</p>
    </footer>
  );
}
