"use client";

import { Check, ChevronDown, Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { cn, fit } from "@/lib/utils";
import { useFormStateContext } from "./form";

type Subject = { id: number; name: string };
type Row = { value: string; name: string };

const tidy = (s: string) => s.trim().replace(/\s+/g, " ");

/** Subjects matching the words, those starting with them first. */
function search(list: Subject[], query: string) {
  const words = tidy(query).toLowerCase().split(" ").filter(Boolean);
  if (!words.length) return list;
  return list
    .filter((s) => words.every((w) => s.name.toLowerCase().includes(w)))
    .sort((a, b) => Number(!a.name.toLowerCase().startsWith(words[0])) - Number(!b.name.toLowerCase().startsWith(words[0])));
}

/** Choose a subject by typing, or add one that is not listed. It is created when the form is sent. */
export function SubjectField({ subjects, defaultValue }: { subjects: Subject[]; defaultValue?: number | null }) {
  const id = useId();
  const { state } = useFormStateContext();
  const error = state?.fields?.subjectId || state?.fields?.newSubject;
  const initial = subjects.find((s) => s.id === defaultValue);
  const [value, setValue] = useState(initial ? String(initial.id) : "");
  const [text, setText] = useState(initial?.name ?? "");
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const name = tidy(text);
  const found = search(subjects, searching ? text : "");
  const known = subjects.some((s) => s.name.toLowerCase() === name.toLowerCase());
  const rows: Row[] = [
    ...found.map((s) => ({ value: String(s.id), name: s.name })),
    ...(searching && name.length >= 2 && !known ? [{ value: "new", name }] : []),
  ];

  // Words that were typed but never chosen must not pass as an answer.
  useEffect(() => {
    input.current?.setCustomValidity(name && !value ? "Choose a subject from the list, or add it." : "");
  }, [name, value]);

  useEffect(() => {
    if (open) list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function choose(row: Row) {
    setValue(row.value);
    setText(row.name);
    setSearching(false);
    setOpen(false);
  }
  function leave() {
    setOpen(false);
    setSearching(false);
    const exact = subjects.find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (!value && exact) choose({ value: String(exact.id), name: exact.name });
  }
  function key(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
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
    <div onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) leave(); }}>
      <label htmlFor={id} className="label">Subject</label>
      <input type="hidden" name="subjectId" value={value} />
      <input type="hidden" name="newSubject" value={value === "new" ? name : ""} />
      <div className="relative">
        <input ref={input} id={id} className="field truncate" style={{ paddingRight: "2.9rem" }} value={text} required placeholder="Search or add a subject" maxLength={80} autoComplete="off"
          role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={open && rows[active] ? `${id}-${active}` : undefined}
          aria-invalid={Boolean(error)} aria-describedby={error || value === "new" ? `${id}-d` : undefined}
          onFocus={(e) => { e.target.select(); setOpen(true); }} onClick={() => setOpen(true)} onKeyDown={key}
          onChange={(e) => { setText(e.target.value); setValue(""); setSearching(true); setActive(0); setOpen(true); }} />
        {text
          ? <button type="button" aria-label="Clear subject" onClick={() => { setText(""); setValue(""); setSearching(true); setActive(0); input.current?.focus(); }} className="absolute top-1/2 right-2.5 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-brand-soft hover:text-ink"><X className="size-4" /></button>
          : <ChevronDown className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-muted" aria-hidden />}
        {open && (
          // Pressing in the list keeps the cursor in the search box.
          <div ref={fit} onMouseDown={(e) => e.preventDefault()} className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-3xl border border-line bg-surface shadow-xl">
            <ul ref={list} id={`${id}-list`} role="listbox" aria-label="Subjects" className="max-h-64 overflow-y-auto overscroll-contain p-2 [scrollbar-color:var(--color-honey)_transparent] [scrollbar-width:thin]">
              {rows.map((row, i) => (
                <li key={row.value} id={`${id}-${i}`} data-index={i} role="option" aria-selected={row.value === value} onClick={() => choose(row)} onPointerMove={() => setActive(i)}
                  className={cn("flex cursor-pointer items-center gap-2 rounded-2xl px-3 py-2 text-sm font-semibold", row.value === "new" && "border border-dashed border-line", row.value === value ? "bg-honey" : i === active && "bg-brand-soft")}>
                  {row.value === "new" && <Plus className="size-4 shrink-0" aria-hidden />}
                  <span className="min-w-0 flex-1 break-words">{row.value === "new" ? `Add “${row.name}” as a new subject` : row.name}</span>
                  {row.value === value && <Check className="size-4 shrink-0" aria-hidden />}
                </li>
              ))}
              {!rows.length && <li className="px-3 py-2 text-sm text-muted">Type a subject name to add it.</li>}
            </ul>
          </div>
        )}
      </div>
      {(error || value === "new") && (
        <p id={`${id}-d`} className={cn("mt-1 text-xs", error ? "font-medium text-danger" : "text-muted")}>{error || "New subject. It is added when you publish."}</p>
      )}
    </div>
  );
}
