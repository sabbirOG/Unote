import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const INK = "#16171d";
const PAPER = "#fffdf8";
const ORANGE = "#f59300";
const HONEY = "#ffc72e";

/** A sheet being written on. */
const Writing = (
  <>
    <g transform="rotate(-7 110 110)">
      <rect x="34" y="30" width="150" height="190" rx="16" fill={PAPER} />
      <path d="M56 74c8-20 16-20 16 0s8 20 16 0 16-20 16 0 8 20 16 0 16-20 16 0" fill="none" stroke={ORANGE} strokeWidth="7" strokeLinecap="round" />
      <path d="M56 112h92M56 138h70" stroke="#ffe596" strokeWidth="8" strokeLinecap="round" />
    </g>
    <g transform="translate(146 74) rotate(38)">
      <path d="M-10 -78a10 10 0 0 1 20 0V0L0 20-10 0Z" fill={INK} />
      <path d="M-10 -52h20" stroke={HONEY} strokeWidth="7" />
    </g>
  </>
);

/** The same lines on a laptop and a phone. */
const Devices = (
  <>
    <rect x="14" y="44" width="150" height="104" rx="14" fill="#2a2c36" stroke={HONEY} strokeWidth="6" />
    <path d="M36 74h84M36 96h58M36 118h72" stroke={HONEY} strokeWidth="8" strokeLinecap="round" />
    <path d="M0 160h176" stroke={HONEY} strokeWidth="8" strokeLinecap="round" />
    <rect x="132" y="78" width="66" height="120" rx="14" fill={HONEY} stroke={INK} strokeWidth="8" />
    <path d="M150 108h32M150 124h20M150 140h27" stroke={INK} strokeWidth="7" strokeLinecap="round" />
  </>
);

/** A document on its way up. */
const Sending = (
  <>
    <rect x="66" y="66" width="120" height="150" rx="16" fill="#ffe596" transform="rotate(9 126 140)" />
    <path d="M42 40h74l40 40v136H42a14 14 0 0 1-14-14V54a14 14 0 0 1 14-14Z" fill={HONEY} />
    <path d="M116 40l40 40h-28a12 12 0 0 1-12-12Z" fill={ORANGE} />
    <circle cx="92" cy="126" r="32" fill={INK} />
    <path d="M92 142v-32M79 122l13-13 13 13" fill="none" stroke={PAPER} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
  </>
);

const tools: Array<{ href: string; title: string; text: string; action: string; art: ReactNode; card: string; muted: string; pill: string }> = [
  { href: "/notebook", title: "Notebook", text: "Write by pen, finger, mouse or keyboard. Download it or publish it.", action: "Start writing", art: Writing,
    card: "bg-honey", muted: "text-ink/80", pill: "bg-ink text-white" },
  { href: "/unote", title: "Unote", text: "Type on one device, read it on another. No account needed.", action: "Open a page", art: Devices,
    card: "bg-ink text-white", muted: "text-white/75", pill: "bg-honey text-ink" },
  { href: "/upload", title: "Upload", text: "Share a PDF or document with students taking the same course.", action: "Share a file", art: Sending,
    card: "bg-surface", muted: "text-muted", pill: "bg-ink text-white" },
];

export function ToolCards() {
  return (
    <section aria-label="Tools" className="mt-4 grid gap-4 lg:grid-cols-3">
      {tools.map((t) => (
        <Link key={t.href} href={t.href} className={cn("group relative flex min-h-72 flex-col items-start overflow-hidden rounded-[2rem] p-7 sm:p-9", t.card)}>
          <span className="font-display text-4xl font-semibold tracking-tight">{t.title}</span>
          <span className={cn("mt-2 max-w-80", t.muted)}>{t.text}</span>
          <span className={cn("relative z-10 mt-auto inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold", t.pill)}>
            {t.action}<ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden />
          </span>
          <svg viewBox="0 0 210 180" className="absolute right-4 -bottom-2 w-36 transition-transform duration-300 group-hover:-translate-y-2 sm:w-52 lg:right-2 lg:w-24 xl:right-4 xl:w-48" aria-hidden="true">{t.art}</svg>
        </Link>
      ))}
    </section>
  );
}
