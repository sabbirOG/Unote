"use client";

import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from "lucide-react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";

export function PdfViewer({ url }: { url: string }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => Promise<void>) | undefined;
    (async () => {
      // The legacy build polyfills APIs that browsers only a few releases old still lack.
      const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as typeof import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
      const task = pdfjs.getDocument({ url });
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
  }, [url]);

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
      const scale = (Math.min(width, 800) / base.width) * zoom;
      const viewport = p.getViewport({ scale });
      const ratio = window.devicePixelRatio || 1;
      const el = canvas.current;
      el.width = Math.floor(viewport.width * ratio);
      el.height = Math.floor(viewport.height * ratio);
      el.style.width = `${Math.floor(viewport.width)}px`;
      el.style.height = `${Math.floor(viewport.height)}px`;
      task = p.render({ canvas: el, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] });
      await task.promise;
    })().catch((err) => {
      if (err?.name !== "RenderingCancelledException" && !cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, page, zoom, width]);

  const pages = doc?.numPages ?? 0;
  return (
    <div className="card overflow-hidden">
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
        </div>
      </div>
      <div ref={box} className="max-h-[75vh] overflow-auto bg-sunken p-2 sm:p-4">
        {failed
          ? <p className="py-16 text-center text-sm text-muted">This PDF could not be previewed. Download it to read it.</p>
          : <>
              {!doc && <div className="skeleton mx-auto aspect-[3/4] w-full max-w-lg" />}
              <canvas ref={canvas} className="mx-auto bg-white shadow-md" />
            </>}
      </div>
    </div>
  );
}
