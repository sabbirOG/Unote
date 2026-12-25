"use client";

import { Check, ChevronDown, Landmark, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { matchUniversities, type UniversityOption } from "@/lib/match";
import { cn } from "@/lib/utils";
import { useFormStateContext } from "./form";

type Row = { value: string; name: string; detail: string };
const NONE: Row = { value: "none", name: "Mine is not listed", detail: "You can choose one later in settings" };

/** A form field for choosing a university by typing its name, short name or district. */
export function UniversityField({ universities, defaultValue, required, optional, allowNone, hint, className, look = "field", name = "universityId", values, onChange, placeholder = "Search by name, short name or district" }: {
  universities: UniversityOption[]; defaultValue?: number | null; required?: boolean; optional?: boolean; allowNone?: boolean; hint?: string; className?: string;
  /** "soft" matches the filled fields of the account pages. */
  look?: "field" | "soft";
  name?: string;
  /** What the form sends for each university, when it is not the id. */
  values?: Record<number, string>;
  /** For filters: called once a university is chosen or cleared. Half-typed words then do not block the form. */
  onChange?: () => void;
  placeholder?: string;
}) {
  const id = useId();
  const { state } = useFormStateContext();
  const error = state?.fields?.[name];
  const valueOf = (u: UniversityOption) => values?.[u.id] ?? String(u.id);
  const [value, setValue] = useState(() => {
    const u = universities.find((x) => x.id === defaultValue);
    return u ? valueOf(u) : "";
  });
  const [text, setText] = useState(universities.find((u) => u.id === defaultValue)?.name ?? "");
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [active, setActive] = useState(0);
  const [above, setAbove] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  // Opening the list shows everything; it narrows only once something is typed.
  const found = matchUniversities(universities, searching ? text : "");
  const rows: Row[] = [...found.map((u) => ({ value: valueOf(u), name: u.name, detail: [u.shortName, u.location].filter(Boolean).join(" · ") })), ...(allowNone ? [NONE] : [])];

  // Words that were typed but never chosen must not pass as an answer.
  useEffect(() => {
    input.current?.setCustomValidity(!onChange && text.trim() && !value ? "Choose your university from the list." : "");
  }, [text, value, onChange]);

  useEffect(() => {
    const box = list.current;
    const item = open && box?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!box || !item) return;
    if (item.offsetTop < box.scrollTop) box.scrollTop = item.offsetTop - 8;
    else if (item.offsetTop + item.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = item.offsetTop + item.offsetHeight - box.clientHeight + 8;
  }, [open, active]);

  function show() {
    if (open) return;
    const box = root.current!.getBoundingClientRect();
    const below = window.innerHeight - box.bottom;
    setAbove(below < 300 && box.top > below);
    setActive(Math.max(0, rows.findIndex((r) => r.value === value)));
    setOpen(true);
  }
  function choose(row: Row) {
    // The hidden input must hold the new value before the filter reads the form.
    flushSync(() => {
      setValue(row.value);
      setText(row.name);
      setSearching(false);
      setOpen(false);
    });
    onChange?.();
  }
  function leave() {
    setOpen(false);
    setSearching(false);
    // A full name or a short name that belongs to one university counts as choosing it.
    const q = text.trim().toLowerCase();
    if (!q || value) return;
    const same = universities.filter((u) => u.name.toLowerCase() === q);
    const exact = same.length ? same : universities.filter((u) => u.shortName.toLowerCase() === q);
    if (exact.length === 1) choose({ value: valueOf(exact[0]), name: exact[0].name, detail: "" });
  }
  function key(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return show();
      setActive((i) => Math.max(0, Math.min(rows.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      if (rows[active]) choose(rows[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div className={className} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) leave(); }}>
      <label htmlFor={id} className={look === "soft" ? "mb-2 block text-sm font-semibold" : "label"}>University{optional && <span className="ml-1 font-normal text-muted">(optional)</span>}</label>
      <input type="hidden" name={name} value={value} />
      <div ref={root} className="relative">
        <Landmark className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" aria-hidden />
        <input ref={input} id={id} value={text} required={required} placeholder={placeholder} autoComplete="off" spellCheck={false}
          role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={open && rows[active] ? `${id}-${active}` : undefined}
          aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${id}-d` : undefined}
          onFocus={(e) => { e.target.select(); show(); }} onClick={show} onKeyDown={key}
          onChange={(e) => {
            const cleared = value && !e.target.value;
            flushSync(() => { show(); setText(e.target.value); setValue(""); setSearching(true); setActive(0); });
            if (cleared) onChange?.();
          }}
          className={cn("truncate", look === "soft" ? cn("h-14 w-full rounded-2xl bg-paper outline-none ring-1 transition-shadow placeholder:text-muted/85 focus:ring-2", error ? "ring-danger" : "ring-ink") : "field")} style={{ paddingLeft: "2.9rem", paddingRight: "2.9rem" }} />
        {text
          ? <button type="button" aria-label="Clear university" onClick={() => { flushSync(() => { setText(""); setValue(""); setSearching(true); setActive(0); }); if (value) onChange?.(); input.current?.focus(); }} className="absolute top-1/2 right-2.5 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-brand-soft hover:text-ink"><X className="size-4" /></button>
          : <ChevronDown className={cn("pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-muted transition-transform", open && "rotate-180")} aria-hidden />}
        {open && (
          // Pressing in the list keeps the cursor in the search box.
          <div onMouseDown={(e) => e.preventDefault()} className={cn("absolute inset-x-0 z-30", onChange && "lg:right-auto lg:w-96",
            " overflow-hidden rounded-3xl border border-line bg-surface shadow-xl", above ? "bottom-full mb-2" : "top-full mt-2")}>
            <p role="status" className="border-b border-line px-5 py-2 text-xs font-semibold text-muted">
              {!searching || !text.trim() ? `${universities.length} universities` : found.length ? `${found.length} found` : "Nothing matches. Try a shorter word."}
            </p>
            <ul ref={list} id={`${id}-list`} role="listbox" aria-label="Universities" className="relative max-h-64 overflow-y-auto overscroll-contain p-2 [scrollbar-color:var(--color-honey)_transparent] [scrollbar-width:thin]">
              {rows.map((row, i) => (
                <li key={row.value} id={`${id}-${i}`} data-index={i} role="option" aria-selected={row.value === value} aria-label={row.name} onClick={() => choose(row)} onPointerMove={() => setActive(i)}
                  className={cn("flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2", row === NONE && "mt-1 border border-dashed border-line", row.value === value ? "bg-honey" : i === active && "bg-brand-soft")}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm leading-snug font-semibold"><Marked text={row.name} query={searching ? text : ""} /></span>
                    <span className={cn("block text-xs", row.value === value ? "text-ink" : "text-muted")}>{row.detail}</span>
                  </span>
                  {row.value === value && <Check className="size-4 shrink-0" aria-hidden />}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {(error || hint) && <p id={`${id}-d`} className={cn("mt-1 text-xs", error ? "font-medium text-danger" : "text-muted")}>{error || hint}</p>}
    </div>
  );
}

/** Shows which part of a name matched. */
function Marked({ text, query }: { text: string; query: string }) {
  const q = query.trim().toLowerCase();
  const at = q ? text.toLowerCase().indexOf(q) : -1;
  if (at < 0) return text;
  return <>{text.slice(0, at)}<mark className="rounded bg-honey text-inherit">{text.slice(at, at + q.length)}</mark>{text.slice(at + q.length)}</>;
}
