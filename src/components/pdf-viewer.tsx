"use client";

import { ChevronLeft, ChevronRight, Maximize2, Minimize2, ZoomIn, ZoomOut } from "lucide-react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const CHUNK = 256 * 1024;

/** Saves a small copy of the drawn first page, if there is none yet. Failing only means no picture. */
async function savePreview(address: string, page: HTMLCanvasElement) {
  if ((await fetch(address, { method: "HEAD", cache: "no-store" })).ok) return;
  const scale = Math.min(1, 800 / page.width);
  const small = document.createElement("canvas");
  small.width = Math.round(page.width * scale);
  small.height = Math.round(page.height * scale);
  const context = small.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, small.width, small.height);
  context.drawImage(page, 0, 0, small.width, small.height);
  const image = await new Promise<Blob | null>((done) => small.toBlob(done, "image/jpeg", 0.7));
  if (image) await fetch(address, { method: "PUT", body: image });
}

export function PdfViewer({ url, size, preview, canSavePreview }: { url: string; size: number; preview: string; canSavePreview: boolean }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [failed, setFailed] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const saved = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const pages = doc?.numPages ?? 0;

  function toggleFull() {
    // Phones without the fullscreen API still get the viewer covering the whole window.
    if (!full) void frame.current?.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) void document.exitFullscreen();
    setFull(!full);
  }

  useEffect(() => {
    if (!full) return;
    const onChange = () => !document.fullscreenElement && setFull(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
      else if (e.key === "ArrowRight") setPage((p) => Math.min(pages || 1, p + 1));
      else if (e.key === "ArrowLeft") setPage((p) => Math.max(1, p - 1));
    };
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.style.overflow = overflow;
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("keydown", onKey);
    };
  }, [full, pages]);

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => Promise<void>) | undefined;
    (async () => {
      // The legacy build polyfills APIs that browsers only a few releases old still lack.
      const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as typeof import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
      // Fetches only the parts the page on screen needs, so a long scan opens without downloading it all.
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
      if (!cancelled) setDoc(loaded);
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
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!doc || !width || !canvas.current) return;
    let task: RenderTask | undefined;
    let cancelled = false;
    (async () => {
      const p = await doc.getPage(page);
      if (cancelled || !canvas.current) return;
      const base = p.getViewport({ scale: 1 });
      const scale = (Math.min(width, full ? 1200 : 800) / base.width) * zoom;
      const viewport = p.getViewport({ scale });
      const ratio = window.devicePixelRatio || 1;
      const el = canvas.current;
      el.width = Math.floor(viewport.width * ratio);
      el.height = Math.floor(viewport.height * ratio);
      el.style.width = `${Math.floor(viewport.width)}px`;
      el.style.height = `${Math.floor(viewport.height)}px`;
      task = p.render({ canvas: el, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] });
      await task.promise;
      if (cancelled) return;
      setDrawn(true);
      if (canSavePreview && page === 1 && !saved.current) {
        saved.current = true;
        void savePreview(preview, el).catch(() => {});
      }
    })().catch((err) => {
      if (err?.name !== "RenderingCancelledException" && !cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, page, zoom, width, full, preview, canSavePreview]);

  return (
    <div ref={frame} className={cn("card overflow-hidden", full && "fixed inset-0 z-50 flex flex-col rounded-none")}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
        <div className="flex items-center gap-1">
          <button className="btn btn-ghost btn-sm" onClick={() => setPage((p) => p - 1)} disabled={page <= 1} aria-label="Previous page"><ChevronLeft className="size-4" /></button>
          <span className="min-w-24 text-center text-sm tabular-nums" aria-live="polite">{pages ? `Page ${page} of ${pages}` : "Loading…"}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setPage((p) => p + 1)} disabled={page >= pages} aria-label="Next page"><ChevronRight className="size-4" /></button>
        </div>
        <div className="flex items-center gap-1">
          <button className="btn btn-ghost btn-sm" onClick={() => setZoom((z) => z - 0.25)} disabled={zoom <= 0.5} aria-label="Zoom out"><ZoomOut className="size-4" /></button>
          <span className="w-12 text-center text-sm tabular-nums">{Math.round(zoom * 100)}%</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setZoom((z) => z + 0.25)} disabled={zoom >= 2.5} aria-label="Zoom in"><ZoomIn className="size-4" /></button>
          <button className="btn btn-ghost btn-sm" onClick={toggleFull} aria-label={full ? "Exit full screen" : "Full screen"}>{full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}</button>
        </div>
      </div>
      <div ref={box} className={cn("overflow-auto bg-sunken p-2 sm:p-4", full ? "min-h-0 flex-1" : "max-h-[75vh]")}>
        {failed
          ? <p className="py-16 text-center text-sm text-muted">This PDF could not be previewed. Download it to read it.</p>
          : <>
              {!drawn && (
                // In the page as sent, so it appears before the viewer's code has even loaded.
                <div className="skeleton mx-auto min-h-96 w-full max-w-[800px]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private, sized by the server already */}
                  <img src={preview} alt="" className="w-full" />
                </div>
              )}
              <canvas ref={canvas} className={cn("mx-auto bg-white shadow-md", !drawn && "hidden")} />
            </>}
      </div>
    </div>
  );
}
