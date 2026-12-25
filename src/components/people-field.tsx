"use client";

import { UserPlus, X } from "lucide-react";
import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { cn, fit } from "@/lib/utils";
import { FieldError } from "./form";

export type PersonInput = { name: string; username?: string };
export const MAX_PEOPLE = 10;

/** Names to credit. Anyone can be typed in; members can be found by username and get a link. */
export function PeopleField({ initial = [], className }: { initial?: PersonInput[]; className?: string }) {
  const id = useId();
  const [people, setPeople] = useState(initial);
  const [text, setText] = useState("");
  const [found, setFound] = useState<PersonInput[]>([]);
  const [active, setActive] = useState(-1);
  const query = text.trim();
  const name = query.replace(/\s+/g, " ").replace(/^@/, "");

  useEffect(() => {
    setActive(-1);
    if (name.length < 2) return setFound([]);
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/people?q=${encodeURIComponent(name)}`, { signal: stop.signal });
        if (res.ok) setFound(await res.json());
      } catch { /* typing went on, or offline: the name can still be added as it is */ }
    }, 200);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [name]);

  const choices = found.filter((f) => !people.some((p) => p.username === f.username));
  /** What was typed. An exact @username is that member, looked up when the list has not arrived yet. */
  async function enter() {
    const typed = { name };
    const mine = (list: PersonInput[]) => (query.startsWith("@") ? list.find((f) => f.username?.toLowerCase() === name.toLowerCase()) : undefined);
    const known = mine(found);
    if (known) return add(known);
    add(typed);
    if (!name || !query.startsWith("@")) return;
    try {
      const res = await fetch(`/api/people?q=${encodeURIComponent(name)}`);
      const member = res.ok && mine(await res.json());
      if (member) setPeople((list) => (list.some((p) => p.username === member.username) ? list.filter((p) => p !== typed) : list.map((p) => (p === typed ? member : p))));
    } catch { /* offline: the name stays as it was typed */ }
  }
  function add(person: PersonInput) {
    setText("");
    setFound([]);
    if (!person.name || people.length >= MAX_PEOPLE) return;
    if (people.some((p) => (person.username ? p.username === person.username : !p.username && p.name.toLowerCase() === person.name.toLowerCase()))) return;
    setPeople([...people, person]);
  }
  function key(e: KeyboardEvent) {
    if (e.key === "Enter" || e.key === ",") {
      if (!name && e.key === "Enter") return;
      e.preventDefault();
      if (choices[active]) add(choices[active]);
      else void enter();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(-1, Math.min(choices.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Escape") setFound([]);
  }

  return (
    <div className={className}>
      <label htmlFor={id} className="label">References (people) <span className="ml-1 font-normal text-muted">(optional)</span></label>
      <input type="hidden" name="people" value={JSON.stringify(people)} />
      {people.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2" aria-label="Added references">
          {people.map((p, i) => (
            <li key={p.username ?? p.name} className="inline-flex max-w-full items-center gap-1 rounded-full bg-brand-soft py-1 pr-1 pl-3 text-sm font-semibold">
              <span className="truncate">{p.name}{p.username && <span className="font-normal text-muted"> @{p.username}</span>}</span>
              <button type="button" aria-label={`Remove ${p.name}`} onClick={() => setPeople(people.filter((_, j) => j !== i))} className="grid size-6 shrink-0 place-items-center rounded-full hover:bg-honey"><X className="size-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <input id={id} className="field" value={text} maxLength={80} autoComplete="off" disabled={people.length >= MAX_PEOPLE}
          placeholder={people.length >= MAX_PEOPLE ? `Up to ${MAX_PEOPLE} people` : "Add a teacher, friend or @username"}
          role="combobox" aria-expanded={choices.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={choices[active] ? `${id}-${active}` : undefined} aria-describedby={`${id}-d`}
          onChange={(e) => setText(e.target.value)} onKeyDown={key} onBlur={() => void enter()} />
        {choices.length > 0 && (
          // Pressing in the list keeps the cursor in the box, so the name is not added as typed.
          <ul ref={fit} id={`${id}-list`} role="listbox" aria-label="Members" onMouseDown={(e) => e.preventDefault()} className="absolute inset-x-0 top-full z-30 mt-2 rounded-3xl border border-line bg-surface p-2 shadow-xl">
            {choices.map((c, i) => (
              <li key={c.username} id={`${id}-${i}`} role="option" aria-selected={i === active} onClick={() => add(c)} onPointerMove={() => setActive(i)}
                className={cn("flex cursor-pointer items-center gap-2 rounded-2xl px-3 py-2 text-sm font-semibold", i === active && "bg-brand-soft")}>
                <UserPlus className="size-4 shrink-0" aria-hidden /><span className="min-w-0 truncate">{c.name} <span className="font-normal text-muted">@{c.username}</span></span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p id={`${id}-d`} className="mt-1 text-xs text-muted">People who made or helped with this. Press Enter after each name. Members get a link to their profile.</p>
      <FieldError name="people" />
    </div>
  );
}
