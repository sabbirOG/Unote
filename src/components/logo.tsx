import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden="true">
      <path d="M6 2h15l9 9v15a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4Z" fill="#16171d" />
      <path d="M21 2l9 9h-6a3 3 0 0 1-3-3Z" fill="#ffb81c" />
      <path d="M9.5 23V11l13 12V13" fill="none" stroke="#faf9f5" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className="text-[1.05rem] font-extrabold tracking-tight max-[22.5rem]:text-[0.95rem]">NotesforNotes</span>
    </span>
  );
}
