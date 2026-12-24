import { QUALITY_STEPS } from "./compress-pdf";
import { jpegPdf } from "./jpeg-pdf";

// The two finest settings are left out: photos at those sizes open slowly and look no better.
export const MAX_PHOTOS = 30;

/** Turns photos of notes into one PDF, in the browser, at the best quality that stays under `limit` bytes. */
export async function photosToPdf(photos: File[], limit: number) {
  for (const [side, quality] of QUALITY_STEPS.slice(2)) {
    const pages = [];
    let bytes = 0;
    for (const photo of photos) {
      // Applies the camera's rotation tag, so portrait photos stay upright.
      const bitmap = await createImageBitmap(photo, { imageOrientation: "from-image" }).catch(() => {
        throw new Error(`“${photo.name}” could not be read. Use a JPG, PNG or WebP photo.`);
      });
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
      const { width, height } = canvas;
      canvas.width = canvas.height = 0;
      if (!blob) throw new Error("This device could not prepare the photos. Try fewer at a time.");
      pages.push({ data: new Uint8Array(await blob.arrayBuffer()), width, height });
      bytes += blob.size;
      // Already heading over the limit: no need to finish this step.
      if ((bytes / pages.length) * photos.length > limit * 1.3 && pages.length >= 3) break;
    }
    if (pages.length < photos.length || bytes > limit * 0.98) continue;
    return new File([jpegPdf(pages)], "photo-notes.pdf", { type: "application/pdf" });
  }
  throw new Error("These photos are too big together. Use fewer at a time.");
}
