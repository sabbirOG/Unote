import { jpegPdf } from "@/lib/jpeg-pdf";
import { PAGE_H, PAGE_W, type NotebookPage } from "@/lib/notebook";
import { loadFonts, paintPage } from "./draw";

const SCALE = 1.5;

async function render(page: NotebookPage) {
  await loadFonts(page);
  const canvas = document.createElement("canvas");
  canvas.width = PAGE_W * SCALE;
  canvas.height = PAGE_H * SCALE;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(SCALE, SCALE);
  paintPage(ctx, page);
  return canvas;
}

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  // Some browsers read the file after the click returns.
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

const fileName = (title: string) => title.trim().replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80) || "notebook";

export async function downloadPng(page: NotebookPage, title: string, number: number) {
  (await render(page)).toBlob((blob) => blob && save(blob, `${fileName(title)}-page-${number}.png`), "image/png");
}

export async function downloadPdf(pages: NotebookPage[], title: string) {
  const images = [];
  for (const page of pages) {
    const canvas = await render(page);
    const data = Uint8Array.from(atob(canvas.toDataURL("image/jpeg", 0.9).split(",")[1]), (c) => c.charCodeAt(0));
    images.push({ data, width: canvas.width, height: canvas.height });
  }
  save(new Blob([jpegPdf(images)], { type: "application/pdf" }), `${fileName(title)}.pdf`);
}
