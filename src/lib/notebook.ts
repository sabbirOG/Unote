import { z } from "zod";
import { highlight, LANGUAGES, type Language, type Token } from "./code";

// Every page is drawn in these units and scaled to the screen, so it looks the same everywhere (A4 shape).
export const PAGE_W = 1000;
export const PAGE_H = 1414;
export const LINE_H = 40;
export const MAX_PAGES = 30;
export const MAX_NOTEBOOK_BYTES = 2_000_000;

const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const coord = z.number().finite().min(-2000).max(4000);

const stroke = z.object({
  k: z.literal("s"),
  marker: z.boolean(),
  color,
  size: z.number().min(1).max(80),
  /** x, y, pressure (0–100) repeated. */
  pts: z.array(coord).min(3).max(30_000).refine((p) => p.length % 3 === 0),
});
export const FONT_IDS = ["inter", "nunito", "lora", "fraunces", "caveat", "patrick", "mono", "bangla-sans", "bangla-serif"] as const;
export type FontId = (typeof FONT_IDS)[number];
export const PAPERS = ["lined", "grid", "dots", "plain"] as const;
export type Paper = (typeof PAPERS)[number];

const typed = z.object({
  k: z.literal("t"), x: coord, y: coord, color, size: z.number().min(10).max(120), text: z.string().min(1).max(5000),
  font: z.enum(FONT_IDS).optional(), bold: z.boolean().optional(), italic: z.boolean().optional(),
});
const code = z.object({
  k: z.literal("c"), x: coord, y: coord, size: z.number().min(10).max(60),
  lang: z.enum(Object.keys(LANGUAGES) as [Language, ...Language[]]), text: z.string().min(1).max(20_000),
});
/** Which paper the page is printed on. Not drawn content, so a page holding only this is blank. */
const paper = z.object({ k: z.literal("p"), paper: z.enum(PAPERS) });

export const pageSchema = z.array(z.discriminatedUnion("k", [stroke, typed, code, paper])).max(6000);
export const pagesSchema = z.array(pageSchema).min(1).max(MAX_PAGES);

export type Stroke = z.infer<typeof stroke>;
export type TextItem = z.infer<typeof typed>;
export type CodeItem = z.infer<typeof code>;
export type Item = Stroke | TextItem | CodeItem | z.infer<typeof paper>;
export type NotebookPage = Item[];

/** Lines of a text item, wrapped to the page edge. `measure` returns the width of a string. */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number) {
  return text.split("\n").flatMap((line) => {
    const out: string[] = [];
    let current = "";
    for (const word of line.split(/(?<= )/)) {
      if (current && measure(current + word) > maxWidth) {
        out.push(current);
        current = "";
      }
      current += word;
      // A single word longer than the line is broken by characters.
      while (current.length > 1 && measure(current) > maxWidth) {
        let cut = current.length - 1;
        while (cut > 1 && measure(current.slice(0, cut)) > maxWidth) cut--;
        out.push(current.slice(0, cut));
        current = current.slice(cut);
      }
    }
    out.push(current);
    return out;
  });
}

export const paperOf = (page: NotebookPage): Paper => page.find((i) => i.k === "p")?.paper ?? "lined";
export const isBlank = (page: NotebookPage) => page.every((i) => i.k === "p");

export function moveItem(item: Item, dx: number, dy: number): Item {
  if (item.k === "p") return item;
  if (item.k === "s") return { ...item, pts: item.pts.map((v, i) => (i % 3 === 0 ? v + dx : i % 3 === 1 ? v + dy : v)) };
  return { ...item, x: item.x + dx, y: item.y + dy };
}

export const CODE_PAD = 18;
export const CODE_LINE = 1.5;
/** Size and coloured lines of a code block. The font is monospaced (0.6 em), so no measuring is needed. */
export function layoutCode(item: CodeItem) {
  const char = item.size * 0.6;
  const columns = Math.max(8, Math.floor((PAGE_W - item.x - 20 - CODE_PAD * 2) / char));
  const lines: Array<Array<{ text: string; token: Token; column: number }>> = [[]];
  let column = 0;
  for (const { text, token } of highlight(item.text.replace(/\t/g, "    "), item.lang)) {
    text.split("\n").forEach((part, i) => {
      if (i) { lines.push([]); column = 0; }
      while (part) {
        if (column === columns) { lines.push([]); column = 0; }
        const piece = part.slice(0, columns - column);
        lines.at(-1)!.push({ text: piece, token, column });
        column += piece.length;
        part = part.slice(piece.length);
      }
    });
  }
  const longest = Math.max(...lines.map((l) => (l.length ? l.at(-1)!.column + l.at(-1)!.text.length : 0)));
  const head = item.size * 1.4;
  return {
    char, head, lines,
    width: Math.min(PAGE_W - item.x - 20, Math.max(220, longest * char + CODE_PAD * 2)),
    height: head + CODE_PAD * 1.6 + lines.length * item.size * CODE_LINE,
  };
}
