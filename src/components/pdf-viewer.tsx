"use client";

import { ChevronDown, ChevronUp, Download, Maximize2, Minimize2, Minus, MoveHorizontal, Plus, RectangleVertical, RotateCw } from "lucide-react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const CHUNK = 256 * 1024;
const ZOOMS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4];
const GAP = 12;

const PREVIEW_WIDTH = 1400;
/** Phones refuse canvases much larger than this. */
const MAX_PIXELS = 16_000_000;

/** Saves a copy of the drawn first page, unless there is one as sharp already. Failing only means no picture. */
async function savePreview(address: string, page: HTMLCanvasElement) {
  const scale = Math.min(1, PREVIEW_WIDTH / page.width);
  const saved = await fetch(address, { cache: "no-store" });
  if (saved.ok && (await createImageBitmap(await saved.blob())).width >= page.width * scale * 0.9) return;
  const small = document.createElement("canvas");
  small.width = Math.round(page.width * scale);
  small.height = Math.round(page.height * scale);
  const context = small.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, small.width, small.height);
  context.drawImage(page, 0, 0, small.width, small.height);
  const image = await new Promise<Blob | null>((done) => small.toBlob(done, "image/jpeg", 0.8));
  if (image) await fetch(address, { method: "PUT", body: image });
}

/** One sheet in the scrolling column. It is only drawn while near the screen, so long files stay light. */
function Sheet({ doc, number, width, ratio, rotation, root, onDrawn, onFail }: {
  doc: PDFDocumentProxy; number: number; width: number; ratio: number; rotation: number;
  root: HTMLElement; onDrawn: (number: number, canvas: HTMLCanvasElement) => void; onFail: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  // Pages are taken to be the shape of the first until their own is known.
  const [own, setOwn] = useState<{ rotation: number; ratio: number } | null>(null);
  const shape = own?.rotation === rotation ? own.ratio : ratio;

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { root, rootMargin: "60% 0px" });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, [root]);

  useEffect(() => {
    const el = canvas.current!;
    if (!near) {
      // Gives the memory back.
      el.width = el.height = 0;
      return;
    }
    let task: RenderTask | undefined;
    let cancelled = false;
    (async () => {
      const page = await doc.getPage(number);
      if (cancelled) return;
      const turned = (page.rotate + rotation) % 360;
      const base = page.getViewport({ scale: 1, rotation: turned });
      setOwn({ rotation, ratio: base.height / base.width });
      const viewport = page.getViewport({ scale: width / base.width, rotation: turned });
      // Drawn finer than an ordinary screen shows, so handwriting has clean edges.
      const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1.5), Math.sqrt(MAX_PIXELS / (viewport.width * viewport.height)));
      // A page is black until its background is painted.
      el.style.visibility = "hidden";
      el.width = Math.floor(viewport.width * dpr);
      el.height = Math.floor(viewport.height * dpr);
      task = page.render({ canvas: el, viewport, transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0] });
      task.onContinue = (next: () => void) => {
        el.style.visibility = "";
        next();
      };
      await task.promise;
      if (!cancelled) onDrawn(number, el);
    })().catch((err) => {
      if (err?.name !== "RenderingCancelledException" && !cancelled) onFail();
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, number, width, rotation, near, onDrawn, onFail]);

  return (
    <div ref={box} data-page={number} className="mx-auto bg-white shadow-md" style={{ width, height: Math.floor(width * shape) }}>
      <canvas ref={canvas} className="block size-full" />
    </div>
  );
}

function Tool({ label, onClick, disabled, active, children }: { label: string; onClick: () => void; disabled?: boolean; active?: boolean; children: ReactNode }) {
  return (
    <button type="button" className={cn("btn btn-ghost btn-sm", active && "bg-brand-soft")} onClick={onClick} disabled={disabled} aria-label={label} title={label}>
      {children}
    </button>
  );
}

export function PdfViewer({ url, size, preview, canSavePreview }: { url: string; size: number; preview: string; canSavePreview: boolean }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [first, setFirst] = useState(1.414);
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState<"width" | "page">("width");
  const [rotation, setRotation] = useState(0);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [failed, setFailed] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const [full, setFull] = useState(false);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const saved = useRef(false);
  const pages = doc?.numPages ?? 0;

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => Promise<void>) | undefined;
    (async () => {
      // The legacy build polyfills APIs that browsers only a few releases old still lack.
      const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as typeof import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
      // Fetches only the parts the pages on screen need, so a long scan opens without downloading it all.
      // The size is passed in because the server's streamed reply does not always state it.
      let source: Parameters<typeof pdfjs.getDocument>[0] = { url };
      if (size > 2 * CHUNK) {
        const parts = new pdfjs.PDFDataRangeTransport(size, null);
        parts.requestDataRange = async (begin, end) => {
          try {
            const res = await fetch(url, { headers: { Range: `bytes=${begin}-${end - 1}` } });
            if (res.status !== 206) throw new Error(`status ${res.status}`);
            parts.onDataRange(begin, new Uint8Array(await res.arrayBuffer()));
          } catch (err) {
            if (cancelled) return;
            console.error(`PDF preview failed: ${(err as Error).message}`);
            setFailed(true);
          }
        };
        source = { range: parts, rangeChunkSize: CHUNK, disableAutoFetch: true, disableStream: true };
      }
      const task = pdfjs.getDocument(source);
      destroy = () => task.destroy();
      const loaded = await task.promise;
      const sheet = (await loaded.getPage(1)).getViewport({ scale: 1 });
      if (cancelled) return;
      setFirst(sheet.height / sheet.width);
      setDoc(loaded);
    })().catch((err) => {
      if (cancelled) return;
      console.error(`PDF preview failed: ${err?.name}: ${err?.message}`);
      setFailed(true);
    });
    return () => {
      cancelled = true;
      void destroy?.();
    };
  }, [url, size]);

  useEffect(() => {
    if (!root) return;
    const observer = new ResizeObserver(([entry]) => setArea({ width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) }));
    observer.observe(root);
    return () => observer.disconnect();
  }, [root]);

  const ratio = rotation % 180 ? 1 / first : first;
  const base = fit === "width" ? Math.min(area.width, full ? 1100 : 900) : Math.min(area.width, Math.floor(area.height / ratio));
  const width = Math.max(0, Math.floor(base * zoom));

  const onDrawn = useRef((number: number, canvas: HTMLCanvasElement) => {
    if (number !== 1) return;
    setDrawn(true);
    if (canSavePreview && !saved.current && !canvas.dataset.turned) {
      saved.current = true;
      void savePreview(preview, canvas).catch(() => {});
    }
  });
  const onFail = useRef(() => setFailed(true));

  function goTo(number: number) {
    const target = Math.max(1, Math.min(pages, number));
    const sheet = root?.querySelector<HTMLElement>(`[data-page="${target}"]`);
    if (root && sheet) root.scrollTop += sheet.getBoundingClientRect().top - root.getBoundingClientRect().top - GAP;
    setPage(target);
  }

  function onScroll() {
    if (!root) return;
    const line = root.getBoundingClientRect().top + root.clientHeight / 3;
    const sheets = [...root.querySelectorAll<HTMLElement>("[data-page]")];
    const atEnd = root.scrollTop + root.clientHeight >= root.scrollHeight - 2;
    const current = atEnd ? sheets.at(-1) : sheets.find((s) => s.getBoundingClientRect().bottom > line);
    if (current) setPage(Number(current.dataset.page));
  }

  // Changing the size keeps the same page in view.
  const reading = useRef(1);
  useEffect(() => { reading.current = page; }, [page]);
  useLayoutEffect(() => {
    const sheet = root?.querySelector<HTMLElement>(`[data-page="${reading.current}"]`);
    if (root && sheet && reading.current > 1) root.scrollTop += sheet.getBoundingClientRect().top - root.getBoundingClientRect().top - GAP;
  }, [root, width]);

  const step = (direction: 1 | -1) => setZoom((z) => {
    const next = direction > 0 ? ZOOMS.find((v) => v > z + 0.001) : [...ZOOMS].reverse().find((v) => v < z - 0.001);
    return next ?? z;
  });

  // Ctrl and the wheel zoom the document rather than the whole site.
  useEffect(() => {
    if (!root) return;
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      if (e.timeStamp - last < 120) return;
      last = e.timeStamp;
      step(e.deltaY < 0 ? 1 : -1);
    };
    root.addEventListener("wheel", onWheel, { passive: false });
    return () => root.removeEventListener("wheel", onWheel);
  }, [root]);

  function toggleFull() {
    // Phones without the fullscreen API still get the viewer covering the whole window.
    if (!full) void frame.current?.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) void document.exitFullscreen();
    setFull(!full);
    root?.focus();
  }

  useEffect(() => {
    if (!full) return;
    const onChange = () => !document.fullscreenElement && setFull(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.style.overflow = overflow;
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("keydown", onKey);
    };
  }, [full]);

  return (
    <div ref={frame} className={cn("card overflow-hidden", full && "fixed inset-0 z-50 flex flex-col rounded-none")}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement) return;
        if (e.key === "ArrowRight") goTo(page + 1);
        else if (e.key === "ArrowLeft") goTo(page - 1);
        else if ((e.ctrlKey || e.metaKey) && (e.key === "+" || e.key === "=")) { e.preventDefault(); step(1); }
        else if ((e.ctrlKey || e.metaKey) && e.key === "-") { e.preventDefault(); step(-1); }
      }}>
      <div role="toolbar" aria-label="PDF tools" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-line bg-surface px-2 py-1.5">
        <div className="flex items-center gap-0.5">
          <Tool label="Previous page" onClick={() => goTo(page - 1)} disabled={page <= 1}><ChevronUp className="size-4" /></Tool>
          <input aria-label="Page number" inputMode="numeric" disabled={!pages} value={typed ?? String(page)}
            className="h-8 w-12 rounded-md border border-line bg-surface text-center text-sm tabular-nums"
            onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value.replace(/\D/g, ""))} onBlur={() => setTyped(null)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              if (typed) goTo(Number(typed));
              setTyped(null);
            }} />
          <span className="px-1 text-sm text-muted tabular-nums">of {pages || "…"}</span>
          <span className="sr-only" aria-live="polite">{pages ? `Page ${page} of ${pages}` : "Loading…"}</span>
          <Tool label="Next page" onClick={() => goTo(page + 1)} disabled={page >= pages}><ChevronDown className="size-4" /></Tool>
        </div>
        <div className="flex items-center gap-0.5">
          <Tool label="Zoom out" onClick={() => step(-1)} disabled={zoom <= ZOOMS[0]}><Minus className="size-4" /></Tool>
          <span className="w-12 text-center text-sm tabular-nums">{Math.round(zoom * 100)}%</span>
          <Tool label="Zoom in" onClick={() => step(1)} disabled={zoom >= ZOOMS.at(-1)!}><Plus className="size-4" /></Tool>
          <Tool label={fit === "width" ? "Fit to page" : "Fit to width"} onClick={() => { setFit(fit === "width" ? "page" : "width"); setZoom(1); }}>
            {fit === "width" ? <RectangleVertical className="size-4" /> : <MoveHorizontal className="size-4" />}
          </Tool>
          <Tool label="Rotate" onClick={() => setRotation((r) => (r + 90) % 360)}><RotateCw className="size-4" /></Tool>
        </div>
        <div className="flex items-center gap-0.5">
          <a className="btn btn-ghost btn-sm" href={url.replace("preview=1", "download=1")} aria-label="Save a copy" title="Save a copy"><Download className="size-4" /></a>
          <Tool label={full ? "Exit full screen" : "Full screen"} onClick={toggleFull}>{full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}</Tool>
        </div>
      </div>
      <div ref={setRoot} onScroll={onScroll} tabIndex={0} role="region" aria-label="Document pages"
        className={cn("relative overflow-auto bg-[#e6e6e6] p-2 sm:p-3", full ? "min-h-0 flex-1" : "h-[75vh]")}>
        {failed
          ? <p className="py-16 text-center text-sm text-muted">This PDF could not be previewed. Download it to read it.</p>
          : <>
              {!drawn && (
                // In the page as sent, so it appears before the viewer's code has even loaded. It lies over
                // the sheets: were it above them, it would push the first out of view and it would never be drawn.
                <div className="skeleton absolute inset-x-2 top-2 z-10 mx-auto min-h-96 max-w-[900px] sm:inset-x-3 sm:top-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private, sized by the server already */}
                  <img src={preview} alt="" className="w-full" />
                </div>
              )}
              {doc && width > 0 && root && (
                <div className="space-y-3">
                  {Array.from({ length: pages }, (_, i) => (
                    <Sheet key={i} doc={doc} number={i + 1} width={width} ratio={ratio} rotation={rotation} root={root} onDrawn={onDrawn.current} onFail={onFail.current} />
                  ))}
                </div>
              )}
            </>}
      </div>
    </div>
  );
}
