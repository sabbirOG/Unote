import { jpegPdf } from "./jpeg-pdf";

// Long enough to read handwriting, small enough that thirty pages stay under the upload limit.
const LONG_SIDE = 2000;
export const MAX_PHOTOS = 30;

/** Turns photos of notes into one PDF, in the browser, so it works from any phone or computer. */
export async function photosToPdf(photos: File[]) {
  const pages = [];
  for (const photo of photos) {
    // Applies the camera's rotation tag, so portrait photos stay upright.
    const bitmap = await createImageBitmap(photo, { imageOrientation: "from-image" }).catch(() => {
      throw new Error(`“${photo.name}” could not be read. Use a JPG, PNG or WebP photo.`);
    });
    const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.8));
    if (!blob) throw new Error("This device could not prepare the photos. Try fewer at a time.");
    pages.push({ data: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height });
  }
  return new File([jpegPdf(pages)], "photo-notes.pdf", { type: "application/pdf" });
}
