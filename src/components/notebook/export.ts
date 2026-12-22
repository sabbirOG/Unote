import { jpegPdf } from "@/lib/jpeg-pdf";
import { PAGE_H, PAGE_W, type NotebookPage } from "@/lib/notebook";
import { paintPage } from "./draw";

const SCALE = 1.5;

function render(page: NotebookPage, font: string) {
  const canvas = document.createElement("canvas");
  canvas.width = PAGE_W * SCALE;
  canvas.height = PAGE_H * SCALE;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(SCALE, SCALE);
  paintPage(ctx, page, font);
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

export function downloadPng(page: NotebookPage, title: string, number: number, font: string) {
  render(page, font).toBlob((blob) => blob && save(blob, `${fileName(title)}-page-${number}.png`), "image/png");
}

export function downloadPdf(pages: NotebookPage[], title: string, font: string) {
  const images = pages.map((page) => {
    const canvas = render(page, font);
    const data = Uint8Array.from(atob(canvas.toDataURL("image/jpeg", 0.9).split(",")[1]), (c) => c.charCodeAt(0));
    return { data, width: canvas.width, height: canvas.height };
  });
  save(new Blob([jpegPdf(images)], { type: "application/pdf" }), `${fileName(title)}.pdf`);
}
