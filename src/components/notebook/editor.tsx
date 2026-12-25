"use client";

import {
  ArrowUpRight, Bold, ChevronLeft, ChevronRight, Circle, ClipboardPaste, Code2, Copy, CopyPlus, Eraser, FileDown, FilePlus2, FileX2, Highlighter, ImageDown, Italic, Lock, LockOpen, Minus,
  MousePointer2, Pen, Redo2, Scissors, Send, Shapes, Square, Trash2, Triangle, Type, Undo2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { LANGUAGES, type Language } from "@/lib/code";
import {
  CODE_MIN_W, FONT_IDS, isBlank, isLocked, layoutCode, MAX_PAGES, moveItem, PAGE_H, PAGE_W, pageSchema, pagesSchema, PAPERS, paperOf,
  type CodeItem, type FontId, type Item, type NotebookPage, type Paper, type Stroke, type TextItem,
} from "@/lib/notebook";
import { toast } from "@/components/toaster";
import { cn } from "@/lib/utils";
import { publishNotebook } from "@/server/actions/notebook";
import { boundsOf, hits, loadFonts, overlaps, paintCode, paintItem, paintPage, paintSelection, SHAPES, shapePoints, type Bounds, type Shape } from "./draw";
import { cursorAt, editorKey } from "./code-keys";
import { downloadPdf, downloadPng } from "./export";
import { CODE_STACK, FONTS, textStack } from "./fonts";
import { Picker } from "./picker";

const TOOLS = {
  pen: ["Pen", Pen], marker: ["Highlighter", Highlighter], eraser: ["Eraser", Eraser], shape: ["Shapes", Shapes],
  text: ["Type text", Type], code: ["Write code", Code2], select: ["Select and move", MousePointer2],
} as const;
type Tool = keyof typeof TOOLS;

const COLORS = [["Black", "#16171d"], ["Blue", "#2b3fce"], ["Red", "#b3261e"], ["Green", "#1d6b45"], ["Yellow", "#f5c542"], ["Orange", "#f07b00"], ["Purple", "#7c3a8c"], ["Pink", "#d6458b"]] as const;
const THICKNESS = [["Extra fine", 1], ["Fine", 2], ["Medium", 4], ["Thick", 8], ["Extra thick", 14]] as const;
const TEXT_SIZES = [14, 16, 18, 20, 24, 28, 32, 36, 42, 48, 56, 64, 72, 84, 96, 120];
const CODE_SIZES = [14, 16, 18, 20, 22, 24, 28, 32, 36, 42, 48, 56];
const SHAPE_ICONS = { line: Minus, arrow: ArrowUpRight, rect: Square, ellipse: Circle, triangle: Triangle };
const PAPER_NAMES: Record<Paper, string> = { lined: "Lined", grid: "Grid", dots: "Dotted", plain: "Plain" };
const DRAFT = "notebook:draft";
// Kept on the device, so things can be pasted into another page or notebook.
const CLIPBOARD = "notebook:clipboard";

const FONT_OPTIONS = FONT_IDS.map((f) => ({ value: f, label: FONTS[f].label, group: FONTS[f].group, style: { fontFamily: FONTS[f].stack } }));
const sizeOptions = (list: number[], current: number) => [...new Set([...list, current])].sort((a, b) => a - b).map((n) => ({ value: n, label: String(n) }));

type Writing = (TextItem | CodeItem) & { at: number | null };
type Active = { id: number; type: string; lastY: number; scroll?: boolean; stroke?: Stroke; from?: { x: number; y: number }; erasing?: NotebookPage; moving?: { chosen: number[]; page: NotebookPage }; box?: { keep: number[]; bounds: Bounds };
  /** Something under the pointer that is picked up if the pointer stays still. */
  hold?: { at: number; timer: ReturnType<typeof setTimeout>; clientX: number; clientY: number; tap?: () => void };
  /** The code window being typed in, dragged by its frame. */
  window?: { x: number; y: number }; resize?: { at: number | null };
};
const HOLD_MS = 400;
const LOCKED = "This is locked in place. Select it and press Unlock first.";

export function NotebookEditor({ id, initialTitle = "", initialPages = [[]], version = 0, signedIn }: {
  id: string | null; initialTitle?: string; initialPages?: NotebookPage[]; signedIn: boolean;
  /** When it was last published, to notice changes made from another device. */
  version?: number;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [pages, setPages] = useState<NotebookPage[]>(initialPages);
  const [index, setIndex] = useState(0);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState<string>(COLORS[0][1]);
  const [size, setSize] = useState(4);
  const [shape, setShape] = useState<Shape>("line");
  const [style, setStyle] = useState<{ font: FontId; size: number; bold: boolean; italic: boolean }>({ font: "inter", size: 28, bold: false, italic: false });
  const [code, setCode] = useState<{ lang: Language; size: number }>({ lang: "c", size: 22 });
  const [finger, setFinger] = useState(true);
  const [writing, setWriting] = useState<Writing | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [dirty, setDirty] = useState(false);
  /** Changes to a published notebook that were left here earlier and are back on the page. */
  const [restored, setRestored] = useState(false);
  /** The published version these changes began from. */
  const base = useRef(version);
  const [width, setWidth] = useState(0);
  const [caret, setCaret] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);

  const canvas = useRef<HTMLCanvasElement>(null);
  const history = useRef<{ past: NotebookPage[][]; future: NotebookPage[][] }>({ past: [], future: [] });
  const active = useRef<Active | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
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
    // Text being typed is shown by its text box. Code is drawn here while its text box stays see-through.
    const visible = writing?.at != null ? page.filter((_, i) => i !== writing.at) : page;
    const codeItem = writing?.k === "c" ? writing : null;
    const draw = () => {
      paint(visible);
      if (selected.length) paintSelection(el.getContext("2d")!, selected.flatMap((i) => page[i] ?? []));
      if (codeItem) paintCode(el.getContext("2d")!, codeItem, cursorAt(codeItem.text, caret));
    };
    draw();
    let current = true;
    void loadFonts(codeItem ? [...visible, codeItem] : visible).then((changed) => { if (changed && current && !active.current) draw(); });
    return () => { current = false; };
    // Plain text does not need a repaint for every letter, so only code is watched while typing.
  }, [width, page, writing?.at, writing?.k === "c" ? writing : null, caret, selected, paint]);

  // Page units shrink with the screen, so phones start with larger letters.
  const measured = width > 0;
  useEffect(() => {
    if (!measured || canvas.current!.clientWidth > 520) return;
    setCode((c) => ({ ...c, size: 36 }));
    setStyle((s) => ({ ...s, size: 42 }));
  }, [measured]);

  // What is not published yet is kept on this device, so a refresh, a link or a login does not lose it.
  const draftKey = id === null ? DRAFT : `${DRAFT}:${id}`;
  useEffect(() => {
    try {
      const draft = JSON.parse(localStorage.getItem(draftKey) ?? "null");
      const parsed = pagesSchema.safeParse(draft?.pages);
      if (parsed.success) {
        setPages(parsed.data);
        setTitle(String(draft.title ?? ""));
        if (id !== null) {
          setDirty(true);
          setRestored(true);
          base.current = Number(draft.version);
        }
      }
    } catch { /* A damaged draft is ignored. */ }
    setLoaded(true);
  }, [id, draftKey]);

  useEffect(() => { if (!restored) base.current = version; }, [restored, version]);

  const latest = useRef({ title, pages });
  /** Keeps everything, words still being typed included. False when this device has no room for it. */
  const keep = useRef<() => boolean>(() => true);
  useEffect(() => {
    latest.current = { title, pages };
    keep.current = () => {
      const now = written();
      if (!loaded || (id !== null && !dirty && now === pages)) return true;
      try {
        localStorage.setItem(draftKey, JSON.stringify({ title, pages: now, version: base.current }));
        return true;
      } catch {
        setStatus("This device is out of space. Download your notes to keep them.");
        return false;
      }
    };
  });
  useEffect(() => {
    const timer = setTimeout(() => keep.current(), 300);
    return () => clearTimeout(timer);
  }, [loaded, title, pages, writing]);
  useEffect(() => {
    const leaving = () => void keep.current();
    const warn = (e: BeforeUnloadEvent) => { if (!keep.current()) e.preventDefault(); };
    window.addEventListener("pagehide", leaving);
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("pagehide", leaving);
      window.removeEventListener("beforeunload", warn);
      leaving();
    };
  }, []);

  function discard() {
    localStorage.removeItem(draftKey);
    history.current = { past: [], future: [] };
    setWriting(null);
    setSelected([]);
    setIndex(0);
    setPages(initialPages);
    setTitle(initialTitle);
    setDirty(false);
    setRestored(false);
    setStatus("");
  }

  function commit(next: NotebookPage[]) {
    history.current.past = [...history.current.past.slice(-60), pages];
    history.current.future = [];
    setPages(next);
    setSelected([]);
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
    setSelected([]);
    setIndex((i) => Math.min(i, next.length - 1));
    setDirty(true);
  }

  /** Applies a change to every selected thing and keeps the selection. */
  function changeSelected(change: (item: Item) => Item) {
    const chosen = selected;
    setPage(page.map((item, i) => (chosen.includes(i) ? change(item) : item)));
    setSelected(chosen);
  }
  function removeSelected() {
    const free = selected.filter((i) => !isLocked(page[i]));
    if (free.length < selected.length) toast(LOCKED, "error");
    if (free.length) setPage(page.filter((_, i) => !free.includes(i)));
  }
  function toggleLock() {
    const lock = !allLocked;
    if (writing) setWriting({ ...writing, locked: lock || undefined });
    else changeSelected((item) => (item.k === "p" ? item : { ...item, locked: lock || undefined }));
    toast(lock ? "Locked in place." : "Unlocked. Hold it to move it.");
  }

  function copySelected() {
    const items = page.flatMap((item, i) => (selected.includes(i) && item.k !== "p" ? { ...item, locked: undefined } : []));
    const text = items.flatMap((item) => (item.k === "t" || item.k === "c" ? item.text : [])).join("\n");
    try { localStorage.setItem(CLIPBOARD, JSON.stringify({ items, text })); } catch { return setStatus("That is too much to copy at once."); }
    // Words also go to the device's clipboard, for pasting into other apps.
    navigator.clipboard?.writeText(text || " ").catch(() => {});
  }
  function addPasted(items: Item[]) {
    const all = finishWriting();
    const target = all[index];
    commit(all.map((p, i) => (i === index ? [...target, ...items] : p)));
    setTool("select");
    setSelected(items.map((_, i) => target.length + i));
  }
  /** The part of the page on screen, below the toolbar, in page units. */
  function inView() {
    const page = canvas.current!.getBoundingClientRect();
    const scale = PAGE_W / page.width;
    const y = Math.min(PAGE_H - 200, Math.max(0, (toolbar.current!.getBoundingClientRect().bottom - page.top) * scale));
    return { x: 0, width: PAGE_W, y, height: Math.max(100, (window.innerHeight - page.top) * scale - y) };
  }
  function openPage(next: number) {
    setSelected([]);
    setIndex(next);
    if (canvas.current!.getBoundingClientRect().top < 0) canvas.current!.scrollIntoView({ block: "start", behavior: "instant" });
  }

  /** `outside` is the text on the device's clipboard, or null when the browser will not say. */
  function pasteItems(outside: string | null) {
    const text = outside?.replace(/\r\n/g, "\n") ?? null;
    let own: { items: Item[]; text: string } | null = null;
    try {
      const raw = JSON.parse(localStorage.getItem(CLIPBOARD) ?? "null");
      const items = pageSchema.safeParse(raw?.items);
      if (items.success && items.data.length) own = { items: items.data, text: String(raw.text ?? "") };
    } catch { /* A damaged clipboard is empty. */ }

    // Something newer was copied elsewhere when the texts differ.
    if (own && (!text?.trim() || text === own.text)) {
      // A little lower each time, so copies do not hide each other.
      const shifted = own.items.map((item) => moveItem(item, 30, 30));
      const view = inView();
      const spots = shifted.flatMap((item) => boundsOf(item) ?? []);
      const top = Math.min(...spots.map((b) => b.y));
      // Pasted where the writer is looking, even if it was copied from further up or down.
      const items = spots.some((b) => overlaps(b, view)) ? shifted : shifted.map((item) => moveItem(item, 0, Math.round(view.y + 40 - top)));
      try { localStorage.setItem(CLIPBOARD, JSON.stringify({ items, text: own.text })); } catch { /* Pasting still works. */ }
      return addPasted(items);
    }
    if (!text?.trim()) return setStatus("Nothing to paste yet. Select something and copy it first.");
    const y = Math.round(inView().y + 50);
    addPasted([tool === "code"
      ? { k: "c", x: 40, y, ...code, text: text.replace(/\t/g, "    ").slice(0, 20_000) }
      : { k: "t", x: 60, y, color, ...style, text: text.slice(0, 5000) }]);
  }

  function clipboardButton(action: "cut" | "copy" | "paste") {
    if (writing) {
      // While typing, these work on the words in the text box.
      area.current?.focus();
      if (action !== "paste") return void document.execCommand(action);
      navigator.clipboard?.readText().then((text) => document.execCommand("insertText", false, text), () => setStatus("Your browser blocked pasting from a button. Press Ctrl+V instead."));
      return;
    }
    if (action === "paste") return void (navigator.clipboard?.readText?.() ?? Promise.reject()).then(pasteItems, () => pasteItems(null));
    copySelected();
    if (action === "cut") removeSelected();
  }

  // Keyboard shortcuts, unless a field is using those keys itself.
  const shortcut = useRef<(e: globalThis.KeyboardEvent) => void>(() => {});
  const pasted = useRef<(e: ClipboardEvent) => void>(() => {});
  useEffect(() => {
    const busyField = (e: Event) => (e.target as HTMLElement).closest?.("input, textarea, [role=combobox], dialog");
    shortcut.current = (e) => {
      if (busyField(e)) return;
      const key = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (key === "z" || key === "y") {
          if (key === "y" || e.shiftKey) travel("future", "past");
          else travel("past", "future");
        } else if (key === "c" && selected.length) copySelected();
        else if (key === "x" && selected.length) { copySelected(); removeSelected(); }
        else if (key === "a" && tool === "select") setSelected(page.flatMap((item, i) => (item.k === "p" ? [] : i)));
        else return;
      } else if ((key === "delete" || key === "backspace") && selected.length) removeSelected();
      else if (key === "escape" && selected.length) setSelected([]);
      else return;
      e.preventDefault();
    };
    pasted.current = (e) => {
      if (busyField(e)) return;
      e.preventDefault();
      pasteItems(e.clipboardData?.getData("text/plain") ?? null);
    };
  });
  useEffect(() => {
    const press = (e: globalThis.KeyboardEvent) => shortcut.current(e);
    const paste = (e: ClipboardEvent) => pasted.current(e);
    window.addEventListener("keydown", press);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("keydown", press);
      window.removeEventListener("paste", paste);
    };
  }, []);

  /** The pages with whatever is being typed on them, or the same pages when that changes nothing. */
  function written(): NotebookPage[] {
    if (!writing) return pages;
    const { at, ...item } = writing;
    const put = (items: NotebookPage) => pages.map((p, i) => (i === index ? items : p));
    const text = item.text.trimEnd();
    if (!text) return at === null ? pages : put(page.filter((_, i) => i !== at));
    const done = { ...item, text } as Item;
    if (at === null) return put([...page, done]);
    return JSON.stringify(done) === JSON.stringify(page[at]) ? pages : put(page.map((v, i) => (i === at ? done : v)));
  }
  /** Puts whatever is being typed onto the page. Returns the pages including it. */
  function finishWriting(): NotebookPage[] {
    const all = written();
    if (writing) setWriting(null);
    return all === pages ? pages : commit(all);
  }

  /** Style buttons change what is being typed now as well as what is typed next. */
  function restyle(change: Partial<typeof style>) {
    setStyle({ ...style, ...change });
    if (writing?.k === "t") setWriting({ ...writing, ...change });
    else if (selected.length) changeSelected((item) => (item.k === "t" ? { ...item, ...change } : item));
  }
  function recode(change: Partial<typeof code>) {
    setCode({ ...code, ...change });
    if (writing?.k === "c") setWriting({ ...writing, ...change });
  }
  function recolor(next: string) {
    setColor(next);
    if (writing?.k === "t") setWriting({ ...writing, color: next });
    else if (selected.length) changeSelected((item) => (item.k === "t" || item.k === "s" ? { ...item, color: next } : item));
  }

  function point(e: { clientX: number; clientY: number }) {
    const box = canvas.current!.getBoundingClientRect();
    const scale = PAGE_W / box.width;
    return { x: Math.round((e.clientX - box.left) * scale), y: Math.round((e.clientY - box.top) * scale) };
  }

  function erase(x: number, y: number) {
    const now = active.current!;
    const left = now.erasing!.filter((item) => isLocked(item) || !hits(item, x, y, 12));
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

  /** Turns the current press into carrying `at` around. */
  function pickUp(at: number) {
    const now = active.current!;
    if (isLocked(page[at])) {
      now.hold = undefined;
      return toast(LOCKED, "error");
    }
    Object.assign(now, { hold: undefined, stroke: undefined, moving: { chosen: [at], page } });
    setSelected([at]);
    navigator.vibrate?.(15);
  }

  /** How far the chosen things may really move, so they never leave the page. */
  function limited(items: Item[], dx: number, dy: number) {
    let [left, right, up, down] = [-PAGE_W, PAGE_W, -PAGE_H, PAGE_H];
    for (const item of items) {
      const b = boundsOf(item);
      if (!b) continue;
      left = Math.max(left, Math.min(0, -b.x));
      right = Math.min(right, Math.max(0, PAGE_W - (item.k === "c" ? CODE_MIN_W + 20 : Math.min(b.width, 80)) - b.x));
      up = Math.max(up, Math.min(0, -b.y));
      down = Math.min(down, Math.max(0, PAGE_H - Math.min(b.height, 80) - b.y));
    }
    return { dx: Math.round(Math.max(left, Math.min(right, dx))), dy: Math.round(Math.max(up, Math.min(down, dy))) };
  }
  // A window without a width of its own keeps the one it has when it starts moving.
  const carry = (item: Item, dx: number, dy: number) => moveItem(item.k === "c" && !item.w ? { ...item, w: Math.round(layoutCode(item).width) } : item, dx, dy);
  const onGrip = (item: CodeItem, x: number, y: number) => {
    const box = layoutCode(item);
    return Math.abs(x - item.x - box.width) < 18 && Math.abs(y - item.y - box.height / 2) < 45;
  };

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.button > 0 && e.pointerType === "mouse") return;
    // Once a stylus shows up, resting fingers and palms stop leaving marks.
    if (e.pointerType === "pen") setFinger(false);
    if (active.current && !(e.pointerType === "pen" && active.current.type === "touch")) return;
    const typing = tool === "text" || tool === "code";
    const scroll = e.pointerType === "touch" && !finger && !typing && tool !== "select";
    const { x, y } = point(e);
    if (writing) {
      e.preventDefault();
      // The frame around the code is a handle: drag it to move the window, or its right edge to resize.
      if (writing.k !== "c" || !(hits(writing, x, y, 0) || onGrip(writing, x, y))) return void finishWriting();
      if (writing.locked) return toast(LOCKED, "error");
      e.currentTarget.setPointerCapture(e.pointerId);
      active.current = { id: e.pointerId, type: e.pointerType, lastY: e.clientY, from: { x, y }, ...(onGrip(writing, x, y) ? { resize: { at: null } } : { window: { x: writing.x, y: writing.y } }) };
      return;
    }
    if (typing) {
      e.preventDefault();
      const kind = tool === "text" ? "t" : "c";
      const at = page.findLastIndex((item) => (item.k === "t" || item.k === "c") && hits(item, x, y, 4));
      setSelected([]);
      if (at < 0) return startWriting(kind, x, y);
      // Tap to edit, hold or drag to move.
      e.currentTarget.setPointerCapture(e.pointerId);
      const own = page[at].k as "t" | "c";
      active.current = {
        id: e.pointerId, type: e.pointerType, lastY: e.clientY, from: { x, y },
        hold: { at, clientX: e.clientX, clientY: e.clientY, timer: setTimeout(() => pickUp(at), HOLD_MS), tap: () => { setTool(own === "t" ? "text" : "code"); startWriting(own, x, y); } },
      };
      return;
    }
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* The pointer already left. */ }
    active.current = { id: e.pointerId, type: e.pointerType, lastY: e.clientY, scroll };
    if (scroll) return;
    // Button 32 is the eraser end of a stylus.
    if (tool === "eraser" || e.buttons & 32) {
      active.current.erasing = page;
      return erase(x, y);
    }
    if (tool === "select") {
      const single = selected.length === 1 ? page[selected[0]] : null;
      if (single?.k === "c" && !single.locked && onGrip(single, x, y)) {
        Object.assign(active.current, { from: { x, y }, resize: { at: selected[0] } });
        return;
      }
      const at = page.findLastIndex((item) => hits(item, x, y, 14));
      active.current.from = { x, y };
      if (at < 0) {
        const keep = e.shiftKey ? selected : [];
        setSelected(keep);
        active.current.box = { keep, bounds: { x, y, width: 0, height: 0 } };
        return;
      }
      const chosen = selected.includes(at) ? selected : e.shiftKey ? [...selected, at] : [at];
      setSelected(chosen);
      active.current.moving = { chosen, page };
      return;
    }
    if (selected.length) setSelected([]);
    // Holding still on words, code or (with the shape tool) anything picks it up instead of drawing.
    const under = page.findLastIndex((item) => (tool === "shape" || item.k !== "s") && hits(item, x, y, 4));
    if (under >= 0) active.current.hold = { at: under, clientX: e.clientX, clientY: e.clientY, timer: setTimeout(() => { active.current!.from = { x, y }; pickUp(under); }, HOLD_MS) };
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
    if (now.hold) {
      if (Math.hypot(e.clientX - now.hold.clientX, e.clientY - now.hold.clientY) < 6) return;
      clearTimeout(now.hold.timer);
      const { at, tap } = now.hold;
      now.hold = undefined;
      if (tap) {
        pickUp(at);
        if (!now.moving) return;
      }
    }
    if (now.from) {
      const { x, y } = point(e);
      // Kept on the page, so nothing can be dragged out of reach.
      const to = { x: Math.max(0, Math.min(PAGE_W, x)), y: Math.max(0, Math.min(PAGE_H, y)) };
      const ctx = canvas.current!.getContext("2d")!;
      if (now.window && writing?.k === "c") {
        const start = { ...writing, ...now.window };
        const { dx, dy } = limited([start], to.x - now.from.x, to.y - now.from.y);
        const moved = carry({ ...writing }, 0, 0) as CodeItem;
        setWriting({ ...writing, w: moved.w, x: start.x + dx, y: start.y + dy });
      } else if (now.resize) {
        const item = now.resize.at === null ? writing : page[now.resize.at];
        if (item?.k !== "c") return;
        const w = Math.round(Math.max(CODE_MIN_W, Math.min(PAGE_W - item.x - 20, to.x - item.x)));
        if (now.resize.at === null) setWriting({ ...writing!, w } as Writing);
        else {
          now.moving = { chosen: [now.resize.at], page: page.map((v) => (v === item ? { ...item, w } : v)) };
          paint(now.moving.page);
          paintSelection(ctx, [{ ...item, w }]);
        }
      } else if (now.moving) {
        const { chosen } = now.moving;
        const free = chosen.filter((i) => !isLocked(page[i]));
        if (!free.length) return;
        const { dx, dy } = limited(free.map((i) => page[i]), to.x - now.from.x, to.y - now.from.y);
        now.moving.page = page.map((item, i) => (free.includes(i) ? carry(item, dx, dy) : item));
        paint(now.moving.page);
        paintSelection(ctx, chosen.map((i) => now.moving!.page[i]));
      } else if (now.box) {
        const bounds = { x: Math.min(now.from.x, to.x), y: Math.min(now.from.y, to.y), width: Math.abs(to.x - now.from.x), height: Math.abs(to.y - now.from.y) };
        now.box.bounds = bounds;
        paint(page);
        paintSelection(ctx, inBox(now.box).map((i) => page[i]), bounds);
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

  const inBox = ({ keep, bounds }: NonNullable<Active["box"]>) => page.flatMap((item, i) => {
    const b = boundsOf(item);
    return keep.includes(i) || (b && bounds.width + bounds.height > 6 && overlaps(b, bounds)) ? i : [];
  });

  function up(e: React.PointerEvent<HTMLCanvasElement>) {
    const now = active.current;
    if (!now || now.id !== e.pointerId) return;
    active.current = null;
    if (now.hold) {
      clearTimeout(now.hold.timer);
      if (now.hold.tap) return e.type === "pointerup" ? now.hold.tap() : undefined;
    }
    if (now.moving) {
      if (now.moving.page !== page) {
        setPage(now.moving.page);
        setSelected(now.moving.chosen);
      }
    } else if (now.box) {
      setSelected(inBox(now.box));
    } else if (now.stroke) {
      // A tap with the shape tool draws nothing.
      if (!now.from || now.stroke.pts.length > 3) setPage([...page, now.stroke]);
    } else if (now.erasing && now.erasing.length !== page.length) setPage(now.erasing);
  }

  /** Double-tapping words or code with the select tool opens them for editing. */
  function openItem(e: React.MouseEvent) {
    if (tool !== "select") return;
    const { x, y } = point(e);
    const item = page.findLast((i) => hits(i, x, y, 4));
    if (item?.k !== "t" && item?.k !== "c") return;
    setSelected([]);
    setTool(item.k === "t" ? "text" : "code");
    startWriting(item.k, x, y);
  }

  function typeKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Escape") finishWriting();
    else if (writing?.k === "c") editorKey(e, writing.lang);
  }

  async function publish() {
    if (busy) return;
    const all = finishWriting();
    setBusy(true);
    setStatus("");
    try {
      const result = await publishNotebook(id, title, JSON.stringify(all));
      if ("error" in result) setStatus(result.error);
      else if (id === null) {
        localStorage.removeItem(draftKey);
        setLoaded(false);
        router.push(`/notebook/${result.id}`);
        // The button stays off until the new page opens, as pressing it again would publish a second copy.
        return;
      } else {
        // Anything drawn while this was on its way still waits to be published.
        if (latest.current.pages === all && latest.current.title === title) {
          localStorage.removeItem(draftKey);
          setDirty(false);
          setRestored(false);
        }
        setStatus("Published.");
        router.refresh();
      }
    } catch {
      setStatus("Could not publish. Check your connection and try again.");
    }
    setBusy(false);
  }

  function insertPage(make: (current: NotebookPage) => NotebookPage) {
    const all = finishWriting();
    commit([...all.slice(0, index + 1), make(all[index]), ...all.slice(index + 1)]);
    openPage(index + 1);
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
  const chosenItems = selected.flatMap((i) => page[i] ?? []);
  const chosenText = chosenItems.find((i) => i.k === "t");
  const look = chosenText ? { font: chosenText.font ?? ("inter" as FontId), size: chosenText.size, bold: !!chosenText.bold, italic: !!chosenText.italic } : style;
  const inkColor = chosenItems.find((i) => i.k === "t" || i.k === "s")?.color ?? color;
  const canCopy = selected.length > 0 || !!writing;
  const allLocked = writing ? !!writing.locked : chosenItems.length > 0 && chosenItems.every(isLocked);
  const px = width / PAGE_W;
  const box = writing?.k === "c" ? layoutCode(writing) : null;

  return (
    <div className="space-y-3">
      {restored && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl bg-brand-soft px-4 py-2.5 text-sm">
          <p className="min-w-0 flex-1 basis-56">{`Your unpublished changes were kept on this device. ${base.current === version ? "Press Update to publish them." : "This notebook has been updated from somewhere else since, and pressing Update replaces that."}`}</p>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={discard}>Discard changes</button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <input value={title} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} className="field min-w-0 flex-1 basis-56" placeholder="Notebook title" aria-label="Notebook title" maxLength={120} />
        <button type="button" className="btn btn-secondary" disabled={empty} onClick={() => void downloadPdf(finishWriting(), title)}><FileDown className="size-4" />PDF</button>
        <button type="button" className="btn btn-secondary" disabled={blank} onClick={() => void downloadPng(finishWriting()[index], title, index + 1)}><ImageDown className="size-4" />PNG</button>
        {signedIn
          ? <button type="button" className="btn btn-primary" disabled={busy || empty} onClick={publish}><Send className="size-4" />{busy ? "Publishing…" : id ? "Update" : "Publish"}</button>
          : <Link href="/login?next=%2Fnotebook%2Fnew" className="btn btn-primary"><Send className="size-4" />Log in to publish</Link>}
      </div>

      <div ref={toolbar} className="card relative z-10 space-y-2 p-2.5 sm:sticky sm:top-[4.5rem]" role="toolbar" aria-label="Writing tools">
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(TOOLS) as Tool[]).map((t) => icon(TOOLS[t][0], TOOLS[t][1], () => { finishWriting(); setSelected([]); setTool(t); }, false, tool === t))}
          <span className="mx-1 h-6 w-px bg-line" aria-hidden />
          {icon("Cut", Scissors, () => clipboardButton("cut"), !canCopy)}
          {icon("Copy", Copy, () => clipboardButton("copy"), !canCopy)}
          {icon("Paste", ClipboardPaste, () => clipboardButton("paste"))}
          <span className="mx-1 h-6 w-px bg-line" aria-hidden />
          {icon(allLocked ? "Unlock" : "Lock in place", allLocked ? LockOpen : Lock, toggleLock, !canCopy, allLocked)}
          {icon("Undo", Undo2, () => travel("past", "future"), !history.current.past.length && !writing)}
          {icon("Redo", Redo2, () => travel("future", "past"), !history.current.future.length)}
          {selected.length > 0
            ? icon("Delete selected", Trash2, removeSelected)
            : icon("Clear page", Trash2, () => { setWriting(null); setPage(page.filter((i) => i.k === "p" || isLocked(i))); }, blank)}
          <span className="mx-1 h-6 w-px bg-line" aria-hidden />
          <Picker label="Paper" value={paperOf(page)} onChange={setPaper} width="w-44" options={PAPERS.map((p) => ({ value: p, label: `${PAPER_NAMES[p]} paper` }))} />
          <label className="flex items-center gap-1.5 text-sm text-muted"><input type="checkbox" className="size-4 shrink-0 accent-ink" checked={finger} onChange={(e) => setFinger(e.target.checked)} />Draw with finger</label>
        </div>

        <div className="flex min-h-11 flex-wrap items-center gap-1.5 border-t border-line pt-2">
          {tool === "shape" && <Picker label="Shape" value={shape} onChange={setShape} width="w-44" options={(Object.keys(SHAPES) as Shape[]).map((k) => {
            const Icon = SHAPE_ICONS[k];
            return { value: k, label: SHAPES[k], sample: <Icon className="size-4" aria-hidden /> };
          })} />}
          {(tool === "pen" || tool === "marker" || tool === "shape") && <Picker label="Thickness" value={size} onChange={setSize} width="w-52"
            options={THICKNESS.map(([name, value]) => ({ value: value as number, label: name, sample: <span className="w-10 shrink-0 rounded-full bg-current" style={{ height: value }} aria-hidden /> }))} />}
          {(tool === "text" || chosenText) && <>
            <Picker label="Font" value={look.font} onChange={(font) => restyle({ font })} width="w-72" options={FONT_OPTIONS} />
            <Picker label="Text size" value={look.size} onChange={(size) => restyle({ size })} columns={4} width="w-60" options={sizeOptions(TEXT_SIZES, look.size)} />
            {icon("Bold", Bold, () => restyle({ bold: !look.bold }), false, look.bold)}
            {icon("Italic", Italic, () => restyle({ italic: !look.italic }), false, look.italic)}
          </>}
          {tool === "code" && <>
            <Picker label="Language" value={code.lang} onChange={(lang) => recode({ lang })} width="w-48" options={(Object.keys(LANGUAGES) as Language[]).map((k) => ({ value: k, label: LANGUAGES[k] }))} />
            <Picker label="Code size" value={code.size} onChange={(size) => recode({ size })} columns={4} width="w-60" options={sizeOptions(CODE_SIZES, code.size)} />
            <span className="text-sm text-muted">Tap the page to open an editor. Drag its frame to move it.</span>
          </>}
          {tool === "select" && !selected.length && <span className="text-sm text-muted">Tap something to select it, or drag a box around several things. Then move, lock, cut or copy.</span>}
          {tool === "eraser" && <span className="text-sm text-muted">Tap or drag over anything to remove it.</span>}
          {(tool === "pen" || tool === "marker" || tool === "shape" || tool === "text" || chosenItems.some((i) => i.k === "s" || i.k === "t")) && (
            <span className="flex flex-wrap items-center gap-1.5">
              {COLORS.map(([name, c]) => (
                <button type="button" key={c} aria-label={name} title={name} aria-pressed={inkColor === c} onMouseDown={(e) => e.preventDefault()} onClick={() => recolor(c)}
                  className={cn("size-7 rounded-full border-2 border-surface", inkColor === c && "ring-2 ring-ink")} style={{ background: c }} />
              ))}
              <label className={cn("relative size-7 overflow-hidden rounded-full border-2 border-surface", !COLORS.some(([, c]) => c === inkColor) && "ring-2 ring-ink")} title="Any colour"
                style={{ background: "conic-gradient(#e33,#ec3,#3b3,#3cc,#33e,#c3c,#e33)" }}>
                <input type="color" value={inkColor} onChange={(e) => recolor(e.target.value)} aria-label="Any colour" className="absolute inset-0 size-full cursor-pointer opacity-0" />
              </label>
            </span>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-3xl">
        <div className="relative">
          <canvas ref={canvas} role="img" aria-label={`Page ${index + 1}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={openItem}
            onContextMenu={(e) => e.preventDefault()}
            className={cn("block w-full scroll-mt-20 touch-none sm:scroll-mt-52 rounded-lg border border-line bg-[#fff] select-none", tool === "text" || tool === "code" ? "cursor-text" : tool === "select" ? "cursor-default" : "cursor-crosshair")}
            style={{ aspectRatio: `${PAGE_W} / ${PAGE_H}`, WebkitTouchCallout: "none" }} />
          {writing && (
            <textarea ref={area} autoFocus value={writing.text} maxLength={writing.k === "c" ? 20_000 : 5000} spellCheck={writing.k === "t"}
              aria-label={writing.k === "c" ? "Code on page" : "Text on page"} placeholder={writing.k === "c" ? "Write code here" : "Type here"}
              autoCapitalize={writing.k === "c" ? "off" : undefined} autoCorrect={writing.k === "c" ? "off" : undefined}
              onChange={(e) => setWriting({ ...writing, text: writing.k === "c" ? e.target.value.replace(/\t/g, "    ") : e.target.value })} onKeyDown={typeKey}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
              onBlur={(e) => { if (!e.relatedTarget?.closest('[role="toolbar"]')) finishWriting(); }}
              className={cn("absolute resize-none overflow-hidden outline-none", writing.k === "t" && "[field-sizing:content]", writing.k === "c" ? "border-0 bg-transparent p-0 break-all whitespace-break-spaces text-transparent caret-white selection:bg-[#264f78]/70 placeholder:text-white/40" : "border border-dashed border-ink bg-transparent p-0 leading-[1.35]")}
              style={{
                left: `${((box?.left ?? writing.x) / PAGE_W) * 100}%`, top: `${((box?.top ?? writing.y) / PAGE_H) * 100}%`, fontSize: writing.size * px,
                ...(writing.k === "t"
                  ? { width: `${((PAGE_W - writing.x - 20) / PAGE_W) * 100}%`, color: writing.color, fontFamily: textStack(writing), fontWeight: writing.bold ? 700 : 400, fontStyle: writing.italic ? "italic" : "normal" }
                  // Exactly as many columns as the drawing has, plus a sliver against rounding, so both wrap alike.
                  : { width: (box!.columns + 0.3) * box!.char * px, height: Math.max(3, box!.lines.length) * box!.row * px, fontFamily: CODE_STACK, lineHeight: `${box!.row * px}px`, textRendering: "geometricPrecision" }),
              }} />
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          {icon("Previous page", ChevronLeft, () => { finishWriting(); openPage(index - 1); }, index === 0)}
          <span className="text-sm text-muted tabular-nums">Page {index + 1} of {pages.length}</span>
          {icon("Next page", ChevronRight, () => { finishWriting(); openPage(index + 1); }, index === pages.length - 1)}
          {icon("Add page", FilePlus2, () => insertPage((current) => current.filter((i) => i.k === "p")), pages.length >= MAX_PAGES)}
          {icon("Duplicate page", CopyPlus, () => insertPage((current) => current), pages.length >= MAX_PAGES || blank)}
          {icon("Delete page", FileX2, removePage, pages.length === 1)}
        </div>
      </div>
      <p role="status" className="text-center text-sm text-muted">{status || (id === null ? "Saved on this device until you publish. Published notebooks are visible to everyone." : "Press Update to publish your changes.")}</p>
    </div>
  );
}
