/** The biggest PDF worth trying to shrink in a browser. */
export const SHRINK_LIMIT = 150 * 1024 * 1024;
const MAX_PAGES = 500;
// Longest side of a page in pixels, and picture quality; each step is smaller than the last.
const STEPS = [[1800, 0.75], [1400, 0.62], [1100, 0.5], [900, 0.4]] as const;

/**
 * Redraws each page as a picture to bring a PDF under `limit` bytes. Meant for scans and photos;
 * selectable text becomes part of the picture. Null if even the smallest step is too big.
 */
export async function shrinkPdf(file: File, limit: number, onProgress: (percent: number) => void, stopped: () => boolean) {
  const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as typeof import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const { PDFDocument } = await import("pdf-lib");
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const source = await task.promise;
    if (source.numPages > MAX_PAGES) return null;
    for (const [side, quality] of STEPS) {
      const out = await PDFDocument.create();
      let bytes = 0;
      for (let number = 1; number <= source.numPages && bytes <= limit; number++) {
        if (stopped()) return null;
        const page = await source.getPage(number);
        const size = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: side / Math.max(size.width, size.height) });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await page.render({ canvas, viewport }).promise;
        const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
        canvas.width = canvas.height = 0;
        if (!blob) return null;
        bytes += blob.size;
        const image = await out.embedJpg(await blob.arrayBuffer());
        out.addPage([size.width, size.height]).drawImage(image, { x: 0, y: 0, width: size.width, height: size.height });
        page.cleanup();
        onProgress(Math.round((number / source.numPages) * 100));
      }
      if (bytes > limit) continue;
      const result = await out.save();
      if (result.byteLength <= limit) return new File([result as Uint8Array<ArrayBuffer>], file.name, { type: "application/pdf" });
    }
    return null;
  } finally {
    await task.destroy();
  }
}
