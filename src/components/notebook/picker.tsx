"use client";

import { Check, ChevronDown } from "lucide-react";
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Option<T> = { value: T; label: string; group?: string; style?: CSSProperties; sample?: ReactNode };

/** The site's own drop-down list. Choosing with a mouse or finger never takes focus, so a text box being typed in stays open. */
export function Picker<T extends string | number>({ label, value, options, onChange, columns = 1, width = "w-56", icon }: {
  label: string; value: T; options: Option<T>[]; onChange: (value: T) => void; columns?: 1 | 4; width?: string; icon?: ReactNode;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const chosen = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  useEffect(() => {
    // Scrolls inside the list only, never the page.
    const box = list.current;
    const item = open && box?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!box || !item) return;
    if (item.offsetTop < box.scrollTop) box.scrollTop = item.offsetTop - 8;
    else if (item.offsetTop + item.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = item.offsetTop + item.offsetHeight - box.clientHeight + 8;
  }, [open, active]);

  // Moved left as far as it takes to stay on the screen.
  useLayoutEffect(() => {
    const box = list.current;
    if (!open || !box) return;
    const over = root.current!.getBoundingClientRect().left + box.offsetWidth + 8 - document.documentElement.clientWidth;
    box.style.left = `${-Math.max(0, over)}px`;
  }, [open]);

  function show() {
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  }
  function choose(index: number) {
    setOpen(false);
    if (options[index].value !== value) onChange(options[index].value);
  }
  function key(e: KeyboardEvent) {
    const step = { ArrowDown: columns, ArrowUp: -columns, ArrowRight: columns > 1 ? 1 : 0, ArrowLeft: columns > 1 ? -1 : 0, Home: -options.length, End: options.length }[e.key];
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); show(); }
      return;
    }
    if (step) { e.preventDefault(); setActive((i) => Math.max(0, Math.min(options.length - 1, i + step))); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(active); }
    else if (e.key === "Escape" || e.key === "Tab") setOpen(false);
  }

  return (
    <div ref={root} className="relative">
      <button type="button" role="combobox" aria-label={label} aria-expanded={open} aria-controls={`${id}-list`} aria-haspopup="listbox" aria-activedescendant={open ? `${id}-${active}` : undefined} title={label}
        onMouseDown={(e) => e.preventDefault()} onClick={() => (open ? setOpen(false) : show())} onKeyDown={key}
        className={cn("flex h-9 max-w-52 items-center gap-2 rounded-full border bg-surface pr-3 pl-3.5 text-sm font-medium transition-colors", open ? "border-ink" : "border-line hover:border-ink/30")}>
        {icon}
        <span className="truncate" style={chosen?.style}>{chosen?.label ?? value}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div ref={list} id={`${id}-list`} role="listbox" aria-label={label} onMouseDown={(e) => e.preventDefault()}
          style={{ animationDuration: "0.15s" }}
          className={cn("rise absolute top-full left-0 z-30 mt-2 max-h-80 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-3xl border border-line bg-surface p-2 shadow-xl [scrollbar-color:var(--color-honey)_transparent] [scrollbar-width:thin]", width, columns === 4 && "grid grid-cols-4 gap-1")}>
          {options.map((o, i) => (
            <Fragment key={o.value}>
              {o.group && o.group !== options[i - 1]?.group && <p role="presentation" className="px-3 pt-3 pb-1 text-xs font-semibold text-muted first:pt-1">{o.group}</p>}
              <div id={`${id}-${i}`} data-index={i} role="option" aria-selected={o.value === value} aria-label={o.label} onClick={() => choose(i)} onPointerMove={() => setActive(i)}
                className={cn("flex cursor-pointer items-center gap-3 rounded-2xl text-ink", columns === 4 ? "h-10 justify-center text-sm font-medium" : "min-h-10 px-3 py-1.5 text-[0.9375rem]",
                  o.value === value ? "bg-honey" : i === active && "bg-brand-soft")}>
                {o.sample}
                <span className={cn("leading-snug", columns === 1 && "min-w-0 flex-1")} style={o.style}>{o.label}</span>
                {columns === 1 && o.value === value && <Check className="size-4 shrink-0" aria-hidden />}
              </div>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
