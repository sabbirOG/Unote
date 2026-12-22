"use client";

import { ChevronLeft, ChevronRight, Eraser, FileDown, FilePlus2, Highlighter, ImageDown, Pen, Redo2, Send, Trash2, Type, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_PAGES, PAGE_H, PAGE_W, pagesSchema, type Item, type NotebookPage, type Stroke, type TextItem } from "@/lib/notebook";
import { publishNotebook } from "@/server/actions/notebook";
import { hits, paintItem, paintPage } from "./draw";
import { downloadPdf, downloadPng } from "./export";

type Tool = "pen" | "marker" | "eraser" | "text";

const COLORS = ["#16171d", "#2b3fce", "#b3261e", "#1d6b45", "#f5c542"];
const SIZES = [2, 4, 8];
const DRAFT = "notebook:draft";

export function NotebookEditor({ id, initialTitle = "", initialPages = [[]], signedIn }: {
  id: string | null; initialTitle?: string; initialPages?: NotebookPage[]; signedIn: boolean;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [pages, setPages] = useState<NotebookPage[]>(initialPages);
  const [index, setIndex] = useState(0);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(SIZES[1]);
  const [finger, setFinger] = useState(true);
  const [writing, setWriting] = useState<(TextItem & { at: number | null }) | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(id !== null);
  const [dirty, setDirty] = useState(false);
  const [width, setWidth] = useState(0);

  const canvas = useRef<HTMLCanvasElement>(null);
  const history = useRef<{ past: NotebookPage[][]; future: NotebookPage[][] }>({ past: [], future: [] });
  const active = useRef<{ id: number; type: string; stroke?: Stroke; erasing?: NotebookPage; lastY: number; scroll?: boolean } | null>(null);
  const page = pages[index];

  const font = () => (canvas.current ? getComputedStyle(canvas.current).fontFamily : "sans-serif");

  const paint = useCallback((items: NotebookPage, live?: Stroke) => {
    const el = canvas.current;
    if (!el?.width) return;
    const ctx = el.getContext("2d")!;
    ctx.setTransform(el.width / PAGE_W, 0, 0, el.width / PAGE_W, 0, 0);
    const family = getComputedStyle(el).fontFamily;
    paintPage(ctx, items, family);
    if (live) paintItem(ctx, live, family);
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
    paint(writing?.at != null ? page.filter((_, i) => i !== writing.at) : page);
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
  }
  const setPage = (items: NotebookPage) => commit(pages.map((p, i) => (i === index ? items : p)));

  function travel(from: "past" | "future", to: "past" | "future") {
    const next = history.current[from].pop();
    if (!next) return;
    history.current[to].push(pages);
    setPages(next);
    setIndex((i) => Math.min(i, next.length - 1));
    setDirty(true);
  }

  function finishWriting() {
    if (!writing) return;
    const { at, ...item } = writing;
    setWriting(null);
    const text = item.text.trimEnd();
    if (at === null) {
      if (text) setPage([...page, { ...item, text }]);
    } else if (!text) setPage(page.filter((_, i) => i !== at));
    else if (text !== (page[at] as TextItem).text) setPage(page.map((v, i) => (i === at ? { ...item, text } : v)));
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

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.button > 0 && e.pointerType === "mouse") return;
    // Once a stylus shows up, resting fingers and palms stop leaving marks.
    if (e.pointerType === "pen") setFinger(false);
    if (active.current && !(e.pointerType === "pen" && active.current.type === "touch")) return;
    const scroll = e.pointerType === "touch" && !finger;
    const { x, y } = point(e);
    if (writing) {
      e.preventDefault();
      return finishWriting();
    }
    if (tool === "text" && !scroll) {
      e.preventDefault();
      const at = page.findLastIndex((item) => item.k === "t" && hits(item, x, y, 4));
      return setWriting(at >= 0 ? { ...(page[at] as TextItem), at } : { k: "t", x: Math.min(x, PAGE_W - 120), y: Math.max(0, y - 16), color, size: 18 + size * 2, text: "", at: null });
    }
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* The pointer already left. */ }
    active.current = { id: e.pointerId, type: e.pointerType, lastY: e.clientY, scroll };
    if (scroll) return;
    // The second bit of `buttons` range 32 is the eraser end of a stylus.
    if (tool === "eraser" || e.buttons & 32) {
      active.current.erasing = page;
      return erase(x, y);
    }
    const pressure = e.pointerType === "pen" ? Math.round(e.pressure * 100) : 50;
    active.current.stroke = { k: "s", marker: tool === "marker", color, size: tool === "marker" ? size * 6 : size, pts: [x, y, pressure] };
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
    if (now.stroke) setPage([...page, now.stroke]);
    else if (now.erasing && now.erasing.length !== page.length) setPage(now.erasing);
  }

  async function publish() {
    setBusy(true);
    setStatus("");
    try {
      const result = await publishNotebook(id, title, JSON.stringify(pages));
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

  const empty = pages.every((p) => !p.length);
  const toolButton = (value: Tool, label: string, Icon: typeof Pen) => (
    <button type="button" key={value} aria-label={label} title={label} aria-pressed={tool === value} onClick={() => { finishWriting(); setTool(value); }}
      className={`btn btn-sm px-2.5 ${tool === value ? "btn-dark" : "btn-secondary"}`}><Icon className="size-4" /></button>
  );
  const icon = (label: string, Icon: typeof Pen, onClick: () => void, disabled = false) => (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="btn btn-secondary btn-sm px-2.5"><Icon className="size-4" /></button>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input value={title} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} className="field min-w-0 flex-1 basis-56" placeholder="Notebook title" aria-label="Notebook title" maxLength={120} />
        <button type="button" className="btn btn-secondary" disabled={empty} onClick={() => downloadPdf(pages, title, font())}><FileDown className="size-4" />PDF</button>
        <button type="button" className="btn btn-secondary" disabled={!page.length} onClick={() => downloadPng(page, title, index + 1, font())}><ImageDown className="size-4" />PNG</button>
        {signedIn
          ? <button type="button" className="btn btn-primary" disabled={busy || empty} onClick={publish}><Send className="size-4" />{busy ? "Publishing…" : id ? "Update" : "Publish"}</button>
          : <Link href="/login?next=%2Fnotebook%2Fnew" className="btn btn-primary"><Send className="size-4" />Log in to publish</Link>}
      </div>

      <div className="sticky top-[6.75rem] z-10 flex flex-wrap items-center gap-2 border-b border-line bg-paper py-2 lg:top-16" role="toolbar" aria-label="Writing tools">
        {toolButton("pen", "Pen", Pen)}
        {toolButton("marker", "Highlighter", Highlighter)}
        {toolButton("eraser", "Eraser", Eraser)}
        {toolButton("text", "Type text", Type)}
        <span className="flex gap-1.5">
          {COLORS.map((c) => (
            <button type="button" key={c} aria-label={`Colour ${c}`} aria-pressed={color === c} onClick={() => setColor(c)}
              className={`size-7 rounded-full border-2 ${color === c ? "border-ink ring-2 ring-brand" : "border-white"}`} style={{ background: c }} />
          ))}
        </span>
        <select value={size} onChange={(e) => setSize(Number(e.target.value))} className="field w-auto py-1.5" aria-label="Thickness">
          {SIZES.map((s, i) => <option key={s} value={s}>{["Fine", "Medium", "Thick"][i]}</option>)}
        </select>
        {icon("Undo", Undo2, () => travel("past", "future"), !history.current.past.length)}
        {icon("Redo", Redo2, () => travel("future", "past"), !history.current.future.length)}
        {icon("Clear page", Trash2, () => setPage([]), !page.length)}
        <label className="flex items-center gap-1.5 text-sm text-muted"><input type="checkbox" checked={finger} onChange={(e) => setFinger(e.target.checked)} />Draw with finger</label>
      </div>

      <div className="mx-auto max-w-3xl">
        <div className="relative">
          <canvas ref={canvas} role="img" aria-label={`Page ${index + 1}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            onContextMenu={(e) => e.preventDefault()}
            className={`block w-full touch-none rounded-lg border border-line bg-[#fff] select-none ${tool === "text" ? "cursor-text" : "cursor-crosshair"}`}
            style={{ aspectRatio: `${PAGE_W} / ${PAGE_H}`, WebkitTouchCallout: "none" }} />
          {writing && (
            <textarea autoFocus value={writing.text} maxLength={5000} aria-label="Text on page" placeholder="Type here"
              onChange={(e) => setWriting({ ...writing, text: e.target.value })} onBlur={finishWriting}
              onKeyDown={(e) => e.key === "Escape" && finishWriting()}
              className="absolute resize-none overflow-hidden border border-dashed border-brand bg-transparent p-0 leading-[1.35] outline-none [field-sizing:content]"
              style={{ left: `${(writing.x / PAGE_W) * 100}%`, top: `${(writing.y / PAGE_H) * 100}%`, width: `${((PAGE_W - writing.x - 20) / PAGE_W) * 100}%`, fontSize: (writing.size * width) / PAGE_W, color: writing.color }} />
          )}
        </div>
        <div className="mt-3 flex items-center justify-center gap-2">
          {icon("Previous page", ChevronLeft, () => { finishWriting(); setIndex(index - 1); }, index === 0)}
          <span className="text-sm text-muted tabular-nums">Page {index + 1} of {pages.length}</span>
          {icon("Next page", ChevronRight, () => { finishWriting(); setIndex(index + 1); }, index === pages.length - 1)}
          {icon("Add page", FilePlus2, () => { commit([...pages, [] as Item[]]); setIndex(pages.length); }, pages.length >= MAX_PAGES)}
        </div>
      </div>
      <p role="status" className="text-center text-sm text-muted">{status || (id === null ? "Saved on this device until you publish. Published notebooks are visible to everyone." : "Press Update to publish your changes.")}</p>
    </div>
  );
}
