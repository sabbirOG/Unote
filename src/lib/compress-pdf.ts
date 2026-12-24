/** The biggest PDF worth trying to shrink in a browser. */
export const SHRINK_LIMIT = 150 * 1024 * 1024;
const MAX_PAGES = 500;
// Longest side of a page in pixels, and picture quality, best first. Shared with photos of notes.
export const QUALITY_STEPS = [[3600, 0.95], [3300, 0.92], [3000, 0.9], [2700, 0.87], [2400, 0.84], [2100, 0.8], [1800, 0.75], [1400, 0.62], [1100, 0.5], [900, 0.4]] as const;
/** Sizes are first guessed from this many pages, so a long file is not redrawn once for every step. */
const SAMPLES = 4;

/**
 * Redraws each page as a picture to bring a PDF under `limit` bytes, at the best quality that fits.
 * Meant for scans and photos; selectable text becomes part of the picture. Null if nothing fits.
 */
export async function shrinkPdf(file: File, limit: number, onProgress: (percent: number) => void, stopped: () => boolean) {
  const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as typeof import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const { PDFDocument } = await import("pdf-lib");
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const source = await task.promise;
    const pages = source.numPages;
    if (pages > MAX_PAGES) return null;

    const draw = async (number: number, side: number, quality: number) => {
      const page = await source.getPage(number);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: side / Math.max(size.width, size.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
      canvas.width = canvas.height = 0;
      page.cleanup();
      if (!blob) throw new Error("This device could not redraw the page.");
      return { blob, size };
    };
    // Spread through the file, since a cover often differs from the rest.
    const samples = [...new Set(Array.from({ length: SAMPLES }, (_, i) => 1 + Math.floor((i * pages) / SAMPLES)))];

    for (const [side, quality] of QUALITY_STEPS) {
      let sampled = 0;
      for (const number of samples) {
        if (stopped()) return null;
        sampled += (await draw(number, side, quality)).blob.size;
      }
      if ((sampled / samples.length) * pages > limit * 0.95) continue;

      const out = await PDFDocument.create();
      let bytes = 0;
      for (let number = 1; number <= pages && bytes <= limit; number++) {
        if (stopped()) return null;
        const { blob, size } = await draw(number, side, quality);
        bytes += blob.size;
        const image = await out.embedJpg(await blob.arrayBuffer());
        out.addPage([size.width, size.height]).drawImage(image, { x: 0, y: 0, width: size.width, height: size.height });
        onProgress(Math.round((number / pages) * 100));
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
