import { Bookmark, Landmark, PenLine } from "lucide-react";
import type { ReactNode } from "react";

const REASONS = [
  { icon: Landmark, text: "Notes from your own university" },
  { icon: PenLine, text: "Notebooks you can publish" },
  { icon: Bookmark, text: "Everything you saved, in one place" },
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="container-page pt-6">
      <div className="panel grid overflow-hidden p-3 lg:min-h-[44rem] lg:grid-cols-[1.15fr_1fr]">
        <div className="relative hidden flex-col px-8 pt-10 lg:flex xl:px-12">
          <p className="max-w-lg font-display text-5xl leading-[1.05] font-semibold tracking-tight xl:text-6xl">Your notes.<br />Your campus.<br />One login.</p>
          <ul className="mt-6 space-y-2.5">
            {REASONS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 font-medium"><span className="grid size-8 place-items-center rounded-full bg-ink text-white"><Icon className="size-4" aria-hidden /></span>{text}</li>
            ))}
          </ul>
          <Collage />
          <svg viewBox="0 0 1000 135" className="mt-auto -mb-3 block w-full" aria-hidden="true">
            <text x="0" y="146" textLength="1000" lengthAdjust="spacingAndGlyphs" fontSize="180" fontWeight="800" letterSpacing="-6" fill="var(--color-honey)">
              Notes<tspan fill="#f59300">for</tspan>Notes
            </text>
          </svg>
        </div>
        <div className="flex rounded-[1.5rem] bg-surface px-5 py-8 sm:px-10 lg:py-12">
          <div className="rise m-auto w-full max-w-md [&_.field]:rounded-2xl [&_.field]:px-4 [&_.field]:py-3">{children}</div>
        </div>
      </div>
    </div>
  );
}

/** Three kinds of note you can keep here, laid on the desk. */
function Collage() {
  return (
    <div className="relative my-6 h-56 max-w-xl" aria-hidden="true">
      <div className="absolute top-6 left-0 w-52 -rotate-6 rounded-2xl bg-surface p-5 shadow-lg">
        <svg viewBox="0 0 170 90" className="w-full">
          <path d="M6 30c8-24 18-24 18 0s10 24 18 0 18-24 18 0 10 24 18 0 18-24 18 0" fill="none" stroke="#f59300" strokeWidth="6" strokeLinecap="round" />
          <path d="M6 60h140M6 80h96" stroke="var(--color-brand-soft)" strokeWidth="8" strokeLinecap="round" />
        </svg>
      </div>
      <div className="absolute top-0 left-44 w-60 rotate-3 rounded-2xl bg-ink p-5 font-mono text-sm leading-6 text-white shadow-lg">
        <p className="text-xs font-semibold text-honey">Python</p>
        <p><span className="text-marker">def</span> area(r):</p>
        <p className="pl-6"><span className="text-marker">return</span> 3.14 * r ** 2</p>
      </div>
      <div className="absolute top-28 left-36 w-56 -rotate-2 overflow-hidden rounded-2xl bg-surface shadow-lg">
        <p className="h-14 overflow-hidden bg-brand-soft pt-3 pl-4 text-5xl leading-none font-extrabold tracking-tighter text-honey">CSE 2215</p>
        <p className="p-3 pl-4 text-sm font-semibold">Binary trees and heaps</p>
      </div>
    </div>
  );
}
