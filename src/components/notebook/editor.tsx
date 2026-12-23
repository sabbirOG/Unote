"use client";

import {
  Bold, ChevronLeft, ChevronRight, Code2, Copy, Eraser, FileDown, FilePlus2, FileX2, Highlighter, ImageDown, Italic, Move, Pen, Redo2, Send, Shapes, Trash2, Type, Undo2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { LANGUAGES, type Language } from "@/lib/code";
import {
  CODE_LINE, CODE_PAD, FONT_IDS, isBlank, layoutCode, MAX_PAGES, moveItem, PAGE_H, PAGE_W, pagesSchema, PAPERS, paperOf,
  type CodeItem, type FontId, type Item, type NotebookPage, type Paper, type Stroke, type TextItem,
} from "@/lib/notebook";
import { cn } from "@/lib/utils";
import { publishNotebook } from "@/server/actions/notebook";
import { hits, loadFonts, paintItem, paintPage, SHAPES, shapePoints, type Shape } from "./draw";
import { downloadPdf, downloadPng } from "./export";
import { CODE_STACK, FONTS, textStack } from "./fonts";

const TOOLS = {
  pen: ["Pen", Pen], marker: ["Highlighter", Highlighter], eraser: ["Eraser", Eraser], shape: ["Shapes", Shapes],
  text: ["Type text", Type], code: ["Write code", Code2], move: ["Move", Move],
} as const;
type Tool = keyof typeof TOOLS;

const COLORS = [["Black", "#16171d"], ["Blue", "#2b3fce"], ["Red", "#b3261e"], ["Green", "#1d6b45"], ["Yellow", "#f5c542"], ["Orange", "#f07b00"], ["Purple", "#7c3a8c"], ["Pink", "#d6458b"]] as const;
const THICKNESS = [["Extra fine", 1], ["Fine", 2], ["Medium", 4], ["Thick", 8], ["Extra thick", 14]] as const;
const TEXT_SIZES = [16, 20, 26, 32, 40, 52, 68, 90];
const CODE_SIZES = [14, 18, 22, 28, 36];
const PAPER_NAMES: Record<Paper, string> = { lined: "Lined", grid: "Grid", dots: "Dotted", plain: "Plain" };
const DRAFT = "notebook:draft";

type Writing = (TextItem | CodeItem) & { at: number | null };
type Active = { id: number; type: string; lastY: number; scroll?: boolean; stroke?: Stroke; from?: { x: number; y: number }; erasing?: NotebookPage; moving?: { index: number; item: Item; moved: Item } };

export function NotebookEditor({ id, initialTitle = "", initialPages = [[]], signedIn }: {
  id: string | null; initialTitle?: string; initialPages?: NotebookPage[]; signedIn: boolean;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [pages, setPages] = useState<NotebookPage[]>(initialPages);
  const [index, setIndex] = useState(0);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState<string>(COLORS[0][1]);
  const [size, setSize] = useState(4);
  const [shape, setShape] = useState<Shape>("line");
  const [style, setStyle] = useState<{ font: FontId; size: number; bold: boolean; italic: boolean }>({ font: "inter", size: 26, bold: false, italic: false });
  const [code, setCode] = useState<{ lang: Language; size: number }>({ lang: "c", size: 22 });
  const [finger, setFinger] = useState(true);
  const [writing, setWriting] = useState<Writing | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(id !== null);
  const [dirty, setDirty] = useState(false);
  const [width, setWidth] = useState(0);

  const canvas = useRef<HTMLCanvasElement>(null);
  const history = useRef<{ past: NotebookPage[][]; future: NotebookPage[][] }>({ past: [], future: [] });
  const active = useRef<Active | null>(null);
  const page = pages[index];

  const paint = useCallback((items: NotebookPage, live?: Stroke) => {
    const el = canvas.current;
    if (!el?.width) return;
    const ctx = el.getContext("2d")!;
    ctx.setTransform(el.width / PAGE_W, 0, 0, el.width / PAGE_W, 0, 0);
    paintPage(ctx, items);
    if (live) paintItem(ctx, live);
  }, []);

  // Keep the drawing buffer as sharp as the screen it is shown on.
  useEffect(() => {
    const el = canvas.current!;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = canvas.current!;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    el.width = Math.round(width * ratio);
    el.height = Math.round((width * ratio * PAGE_H) / PAGE_W);
    // The item being typed is shown by the text box instead.
    const visible = writing?.at != null ? page.filter((_, i) => i !== writing.at) : page;
    paint(visible);
    let current = true;
    void loadFonts(visible).then((changed) => { if (changed && current && !active.current) paint(visible); });
    return () => { current = false; };
  }, [width, page, writing?.at, paint]);

  // A new notebook is kept on this device until it is published, so a refresh or a login does not lose it.
  useEffect(() => {
    if (id !== null) return;
    try {
      const draft = JSON.parse(localStorage.getItem(DRAFT) ?? "null");
      const parsed = pagesSchema.safeParse(draft?.pages);
      if (parsed.success) {
        setPages(parsed.data);
        setTitle(String(draft.title ?? ""));
      }
    } catch { /* A damaged draft is ignored. */ }
    setLoaded(true);
  }, [id]);

  useEffect(() => {
    if (id !== null || !loaded) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT, JSON.stringify({ title, pages }));
      } catch {
        setStatus("This device is out of space. Download your notes to keep them.");
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [id, loaded, title, pages]);

  useEffect(() => {
    if (id === null || !dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [id, dirty]);

  function commit(next: NotebookPage[]) {
    history.current.past = [...history.current.past.slice(-60), pages];
    history.current.future = [];
    setPages(next);
    setDirty(true);
    setStatus("");
    return next;
  }
  const setPage = (items: NotebookPage) => commit(pages.map((p, i) => (i === index ? items : p)));

  function travel(from: "past" | "future", to: "past" | "future") {
    if (writing) return setWriting(null);
    const next = history.current[from].pop();
    if (!next) return;
    history.current[to].push(pages);
    setPages(next);
    setIndex((i) => Math.min(i, next.length - 1));
    setDirty(true);
  }

  // Undo and redo from the keyboard, unless a text field is using those keys itself.
  const shortcut = useRef<(e: globalThis.KeyboardEvent) => void>(() => {});
  useEffect(() => {
    shortcut.current = (e) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).closest("input, textarea")) return;
      const key = e.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      e.preventDefault();
      if (key === "y" || e.shiftKey) travel("future", "past");
      else travel("past", "future");
    };
  });
  useEffect(() => {
    const listen = (e: globalThis.KeyboardEvent) => shortcut.current(e);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  /** Puts whatever is being typed onto the page. Returns the pages including it. */
  function finishWriting(): NotebookPage[] {
    if (!writing) return pages;
    const { at, ...item } = writing;
    setWriting(null);
    const text = item.text.trimEnd();
    if (!text) return at === null ? pages : setPage(page.filter((_, i) => i !== at));
    const done = { ...item, text } as Item;
    if (at === null) return setPage([...page, done]);
    return JSON.stringify(done) === JSON.stringify(page[at]) ? pages : setPage(page.map((v, i) => (i === at ? done : v)));
  }

  /** Style buttons change what is being typed now as well as what is typed next. */
  function restyle(change: Partial<typeof style>) {
    setStyle({ ...style, ...change });
    if (writing?.k === "t") setWriting({ ...writing, ...change });
  }
  function recode(change: Partial<typeof code>) {
    setCode({ ...code, ...change });
    if (writing?.k === "c") setWriting({ ...writing, ...change });
  }
  function recolor(next: string) {
    setColor(next);
    if (writing?.k === "t") setWriting({ ...writing, color: next });
  }

  function point(e: { clientX: number; clientY: number }) {
    const box = canvas.current!.getBoundingClientRect();
    const scale = PAGE_W / box.width;
    return { x: Math.round((e.clientX - box.left) * scale), y: Math.round((e.clientY - box.top) * scale) };
  }

  function erase(x: number, y: number) {
    const now = active.current!;
    const left = now.erasing!.filter((item) => !hits(item, x, y, 12));
    if (left.length !== now.erasing!.length) {
      now.erasing = left;
      paint(left);
    }
  }

  function startWriting(kind: "t" | "c", x: number, y: number) {
    const at = page.findLastIndex((item) => item.k === kind && hits(item, x, y, 4));
    const found = page[at];
    if (found?.k === "t") {
      setStyle({ font: found.font ?? "inter", size: found.size, bold: !!found.bold, italic: !!found.italic });
      setColor(found.color);
      return setWriting({ ...found, at });
    }
    if (found?.k === "c") {
      setCode({ lang: found.lang, size: found.size });
      return setWriting({ ...found, at });
    }
    if (kind === "t") setWriting({ k: "t", x: Math.min(x, PAGE_W - 120), y: Math.max(0, y - Math.round(style.size * 0.7)), color, text: "", at: null, ...style });
    else setWriting({ k: "c", x: Math.min(x, PAGE_W - 360), y: Math.max(0, y - 20), text: "", at: null, ...code });
  }

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.button > 0 && e.pointerType === "mouse") return;
    // Once a stylus shows up, resting fingers and palms stop leaving marks.
    if (e.pointerType === "pen") setFinger(false);
    if (active.current && !(e.pointerType === "pen" && active.current.type === "touch")) return;
    const typing = tool === "text" || tool === "code";
    const scroll = e.pointerType === "touch" && !finger && !typing;
    const { x, y } = point(e);
    if (writing) {
      e.preventDefault();
      finishWriting();
      return;
    }
    if (typing) {
      e.preventDefault();
      return startWriting(tool === "text" ? "t" : "c", x, y);
    }
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* The pointer already left. */ }
    active.current = { id: e.pointerId, type: e.pointerType, lastY: e.clientY, scroll };
    if (scroll) return;
    // Button 32 is the eraser end of a stylus.
    if (tool === "eraser" || e.buttons & 32) {
      active.current.erasing = page;
      return erase(x, y);
    }
    if (tool === "move") {
      const at = page.findLastIndex((item) => hits(item, x, y, 14));
      if (at >= 0) Object.assign(active.current, { from: { x, y }, moving: { index: at, item: page[at], moved: page[at] } });
      return;
    }
    if (tool === "shape") {
      active.current.from = { x, y };
      active.current.stroke = { k: "s", marker: false, color, size, pts: [x, y, 50] };
      return;
    }
    const pressure = e.pointerType === "pen" ? Math.round(e.pressure * 100) : 50;
    active.current.stroke = { k: "s", marker: tool === "marker", color, size: tool === "marker" ? size * 5 + 4 : size, pts: [x, y, pressure] };
    paint(page, active.current.stroke);
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    const now = active.current;
    if (!now || now.id !== e.pointerId) return;
    if (now.scroll) {
      // The canvas swallows touch gestures, so scroll the page by hand for fingers that are not drawing.
      window.scrollBy({ top: now.lastY - e.clientY, behavior: "instant" });
      now.lastY = e.clientY;
      return;
    }
    if (now.from) {
      const { x, y } = point(e);
      // Kept on the page, so nothing can be dragged out of reach.
      const to = { x: Math.max(0, Math.min(PAGE_W, x)), y: Math.max(0, Math.min(PAGE_H, y)) };
      if (now.moving) {
        now.moving.moved = moveItem(now.moving.item, to.x - now.from.x, to.y - now.from.y);
        paint(page.map((item, i) => (i === now.moving!.index ? now.moving!.moved : item)));
      } else {
        now.stroke!.pts = shapePoints(shape, now.from.x, now.from.y, to.x, to.y);
        paint(page, now.stroke);
      }
      return;
    }
    // Styluses report many more points than frames; use all of them.
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const { x, y } = point(ev);
      if (now.erasing) erase(x, y);
      else if (now.stroke) {
        const p = now.stroke.pts;
        if (Math.hypot(x - p[p.length - 3], y - p[p.length - 2]) < 2 || p.length >= 29_997) continue;
        p.push(x, y, ev.pointerType === "pen" ? Math.round(ev.pressure * 100) : 50);
      }
    }
    if (now.stroke) paint(page, now.stroke);
  }

  function up(e: React.PointerEvent<HTMLCanvasElement>) {
    const now = active.current;
    if (!now || now.id !== e.pointerId) return;
    active.current = null;
    if (now.moving) {
      const { index: at, item, moved } = now.moving;
      if (moved !== item) setPage(page.map((v, i) => (i === at ? moved : v)));
    } else if (now.stroke) {
      // A tap with the shape tool draws nothing.
      if (!now.from || now.stroke.pts.length > 3) setPage([...page, now.stroke]);
    } else if (now.erasing && now.erasing.length !== page.length) setPage(now.erasing);
  }

  function typeKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Escape") finishWriting();
    if (e.key !== "Tab" || e.shiftKey || writing?.k !== "c") return;
    e.preventDefault();
    const box = e.currentTarget;
    box.setRangeText("    ", box.selectionStart, box.selectionEnd, "end");
    setWriting({ ...writing, text: box.value });
  }

  async function publish() {
    const all = finishWriting();
    setBusy(true);
    setStatus("");
    try {
      const result = await publishNotebook(id, title, JSON.stringify(all));
      if ("error" in result) return setStatus(result.error);
      setDirty(false);
      if (id === null) {
        localStorage.removeItem(DRAFT);
        setLoaded(false);
        router.push(`/notebook/${result.id}`);
      } else {
        setStatus("Published.");
        router.refresh();
      }
    } catch {
      setStatus("Could not publish. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function insertPage(make: (current: NotebookPage) => NotebookPage) {
    const all = finishWriting();
    commit([...all.slice(0, index + 1), make(all[index]), ...all.slice(index + 1)]);
    setIndex(index + 1);
  }
  function removePage() {
    setWriting(null);
    commit(pages.filter((_, i) => i !== index));
    setIndex(Math.max(0, index - 1));
  }
  function setPaper(paper: Paper) {
    const all = finishWriting();
    commit(all.map((p, i) => (i === index ? [{ k: "p", paper }, ...p.filter((item) => item.k !== "p")] : p)));
  }

  const empty = pages.every(isBlank) && !writing?.text;
  const blank = isBlank(page) && !writing?.text;
  const icon = (label: string, Icon: typeof Pen, onClick: () => void, disabled = false, pressed?: boolean) => (
    // Not taking focus keeps the text box open while its style changes.
    <button type="button" key={label} aria-label={label} title={label} aria-pressed={pressed} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}
      className={cn("btn btn-sm px-2.5", pressed ? "btn-dark" : "btn-secondary")}><Icon className="size-4" /></button>
  );
  const select = (label: string, value: string | number, onChange: (v: string) => void, options: ReactNode) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="field w-auto max-w-44 py-1.5 text-sm" aria-label={label}>{options}</select>
  );
  const sizes = (list: number[]) => list.map((s) => <option key={s} value={s}>{s}</option>);
  const px = width / PAGE_W;
  const box = writing?.k === "c" ? layoutCode({ ...writing, text: writing.text || " " }) : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input value={title} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} className="field min-w-0 flex-1 basis-56" placeholder="Notebook title" aria-label="Notebook title" maxLength={120} />
        <button type="button" className="btn btn-secondary" disabled={empty} onClick={() => void downloadPdf(finishWriting(), title)}><FileDown className="size-4" />PDF</button>
        <button type="button" className="btn btn-secondary" disabled={blank} onClick={() => void downloadPng(finishWriting()[index], title, index + 1)}><ImageDown className="size-4" />PNG</button>
        {signedIn
          ? <button type="button" className="btn btn-primary" disabled={busy || empty} onClick={publish}><Send className="size-4" />{busy ? "Publishing…" : id ? "Update" : "Publish"}</button>
          : <Link href="/login?next=%2Fnotebook%2Fnew" className="btn btn-primary"><Send className="size-4" />Log in to publish</Link>}
      </div>

      <div className="card z-10 space-y-2 p-2.5 sm:sticky sm:top-[4.5rem]" role="toolbar" aria-label="Writing tools">
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(TOOLS) as Tool[]).map((t) => icon(TOOLS[t][0], TOOLS[t][1], () => { finishWriting(); setTool(t); }, false, tool === t))}
          <span className="mx-1 h-6 w-px bg-line" aria-hidden />
          {icon("Undo", Undo2, () => travel("past", "future"), !history.current.past.length && !writing)}
          {icon("Redo", Redo2, () => travel("future", "past"), !history.current.future.length)}
          {icon("Clear page", Trash2, () => { setWriting(null); setPage(page.filter((i) => i.k === "p")); }, blank)}
          <span className="mx-1 h-6 w-px bg-line" aria-hidden />
          {select("Paper", paperOf(page), (v) => setPaper(v as Paper), PAPERS.map((p) => <option key={p} value={p}>{PAPER_NAMES[p]} paper</option>))}
          <label className="flex items-center gap-1.5 text-sm text-muted"><input type="checkbox" className="accent-ink" checked={finger} onChange={(e) => setFinger(e.target.checked)} />Draw with finger</label>
        </div>

        <div className="flex min-h-9 flex-wrap items-center gap-1.5 border-t border-line pt-2">
          {tool === "shape" && select("Shape", shape, (v) => setShape(v as Shape), Object.entries(SHAPES).map(([k, name]) => <option key={k} value={k}>{name}</option>))}
          {(tool === "pen" || tool === "marker" || tool === "shape") && select("Thickness", size, (v) => setSize(Number(v)), THICKNESS.map(([name, s]) => <option key={s} value={s}>{name}</option>))}
          {tool === "text" && <>
            {select("Font", style.font, (v) => restyle({ font: v as FontId }), FONT_IDS.map((f) => <option key={f} value={f} style={{ fontFamily: FONTS[f].stack }}>{FONTS[f].label}</option>))}
            {select("Text size", style.size, (v) => restyle({ size: Number(v) }), sizes(TEXT_SIZES.includes(style.size) ? TEXT_SIZES : [...TEXT_SIZES, style.size].sort((a, b) => a - b)))}
            {icon("Bold", Bold, () => restyle({ bold: !style.bold }), false, style.bold)}
            {icon("Italic", Italic, () => restyle({ italic: !style.italic }), false, style.italic)}
          </>}
          {tool === "code" && <>
            {select("Language", code.lang, (v) => recode({ lang: v as Language }), Object.entries(LANGUAGES).map(([k, name]) => <option key={k} value={k}>{name}</option>))}
            {select("Code size", code.size, (v) => recode({ size: Number(v) }), sizes(CODE_SIZES))}
            <span className="text-sm text-muted">Tap the page to start a code block.</span>
          </>}
          {tool === "move" && <span className="text-sm text-muted">Drag anything on the page to move it.</span>}
          {tool === "eraser" && <span className="text-sm text-muted">Tap or drag over anything to remove it.</span>}
          {(tool === "pen" || tool === "marker" || tool === "shape" || tool === "text") && (
            <span className="flex flex-wrap items-center gap-1.5">
              {COLORS.map(([name, c]) => (
                <button type="button" key={c} aria-label={name} title={name} aria-pressed={color === c} onMouseDown={(e) => e.preventDefault()} onClick={() => recolor(c)}
                  className={cn("size-7 rounded-full border-2 border-surface", color === c && "ring-2 ring-ink")} style={{ background: c }} />
              ))}
              <label className={cn("relative size-7 overflow-hidden rounded-full border-2 border-surface", !COLORS.some(([, c]) => c === color) && "ring-2 ring-ink")} title="Any colour"
                style={{ background: "conic-gradient(#e33,#ec3,#3b3,#3cc,#33e,#c3c,#e33)" }}>
                <input type="color" value={color} onChange={(e) => recolor(e.target.value)} aria-label="Any colour" className="absolute inset-0 size-full cursor-pointer opacity-0" />
              </label>
            </span>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-3xl">
        <div className="relative">
          <canvas ref={canvas} role="img" aria-label={`Page ${index + 1}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            onContextMenu={(e) => e.preventDefault()}
            className={cn("block w-full touch-none rounded-lg border border-line bg-[#fff] select-none", tool === "text" || tool === "code" ? "cursor-text" : tool === "move" ? "cursor-move" : "cursor-crosshair")}
            style={{ aspectRatio: `${PAGE_W} / ${PAGE_H}`, WebkitTouchCallout: "none" }} />
          {writing && (
            <textarea autoFocus value={writing.text} maxLength={writing.k === "c" ? 20_000 : 5000} spellCheck={writing.k === "t"}
              aria-label={writing.k === "c" ? "Code on page" : "Text on page"} placeholder={writing.k === "c" ? "Write code here" : "Type here"}
              autoCapitalize={writing.k === "c" ? "off" : undefined} autoCorrect={writing.k === "c" ? "off" : undefined}
              onChange={(e) => setWriting({ ...writing, text: e.target.value })} onKeyDown={typeKey}
              onBlur={(e) => { if (!e.relatedTarget?.closest('[role="toolbar"]')) finishWriting(); }}
              className={cn("absolute resize-none overflow-hidden outline-none [field-sizing:content]", writing.k === "c" ? "rounded-2xl bg-ink break-all whitespace-pre-wrap text-white placeholder:text-white/50" : "border border-dashed border-ink bg-transparent p-0 leading-[1.35]")}
              style={{
                left: `${(writing.x / PAGE_W) * 100}%`, top: `${(writing.y / PAGE_H) * 100}%`, fontSize: writing.size * px,
                ...(writing.k === "t"
                  ? { width: `${((PAGE_W - writing.x - 20) / PAGE_W) * 100}%`, color: writing.color, fontFamily: textStack(writing), fontWeight: writing.bold ? 700 : 400, fontStyle: writing.italic ? "italic" : "normal" }
                  : { width: `${((PAGE_W - writing.x - 20) / PAGE_W) * 100}%`, minHeight: box!.height * px, fontFamily: CODE_STACK, lineHeight: CODE_LINE, padding: `${(box!.head + CODE_PAD * 0.6) * px}px ${CODE_PAD * px}px ${CODE_PAD * px}px` }),
              }} />
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          {icon("Previous page", ChevronLeft, () => { finishWriting(); setIndex(index - 1); }, index === 0)}
          <span className="text-sm text-muted tabular-nums">Page {index + 1} of {pages.length}</span>
          {icon("Next page", ChevronRight, () => { finishWriting(); setIndex(index + 1); }, index === pages.length - 1)}
          {icon("Add page", FilePlus2, () => insertPage((current) => current.filter((i) => i.k === "p")), pages.length >= MAX_PAGES)}
          {icon("Duplicate page", Copy, () => insertPage((current) => current), pages.length >= MAX_PAGES || blank)}
          {icon("Delete page", FileX2, removePage, pages.length === 1)}
        </div>
      </div>
      <p role="status" className="text-center text-sm text-muted">{status || (id === null ? "Saved on this device until you publish. Published notebooks are visible to everyone." : "Press Update to publish your changes.")}</p>
    </div>
  );
}
