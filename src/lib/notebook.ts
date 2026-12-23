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

/** Locked things stay where they are: they cannot be moved, erased or deleted until unlocked. */
const locked = z.boolean().optional();

const stroke = z.object({
  k: z.literal("s"),
  marker: z.boolean(),
  color,
  size: z.number().min(1).max(80),
  /** x, y, pressure (0–100) repeated. */
  pts: z.array(coord).min(3).max(30_000).refine((p) => p.length % 3 === 0),
  locked,
});
export const FONT_IDS = [
  "caveat", "patrick", "kalam", "indie", "shadows", "gochi", "architect", "reenie", "apple", "dancing",
  "marker", "inter", "nunito", "arimo", "comic", "tinos", "gelasio", "lora", "fraunces", "playfair",
  "anton", "oswald", "pacifico", "mono", "cousine", "bangla-sans", "bangla-serif", "siliguri", "atma", "galada",
] as const;
export type FontId = (typeof FONT_IDS)[number];
export const PAPERS = ["lined", "grid", "dots", "plain"] as const;
export type Paper = (typeof PAPERS)[number];

const typed = z.object({
  k: z.literal("t"), x: coord, y: coord, color, size: z.number().min(10).max(120), text: z.string().min(1).max(5000),
  font: z.enum(FONT_IDS).optional(), bold: z.boolean().optional(), italic: z.boolean().optional(), locked,
});
const code = z.object({
  k: z.literal("c"), x: coord, y: coord, size: z.number().min(10).max(60),
  lang: z.enum(Object.keys(LANGUAGES) as [Language, ...Language[]]), text: z.string().min(1).max(20_000),
  /** Chosen width. Without one the window reaches to the right edge of the page. */
  w: z.number().min(200).max(PAGE_W).optional(), locked,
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
export const isLocked = (item: Item) => item.k !== "p" && !!item.locked;
export const isBlank = (page: NotebookPage) => page.every((i) => i.k === "p");

export function moveItem(item: Item, dx: number, dy: number): Item {
  if (item.k === "p") return item;
  if (item.k === "s") return { ...item, pts: item.pts.map((v, i) => (i % 3 === 0 ? v + dx : i % 3 === 1 ? v + dy : v)) };
  return { ...item, x: item.x + dx, y: item.y + dy };
}

export const CODE_LINE = 1.5;
export const CODE_MIN_W = 260;
/**
 * Everything needed to draw a code block like an editor window: a file tab, numbered lines and a status bar.
 * The font is monospaced (0.6 em), so positions follow from the column and nothing has to be measured.
 */
export function layoutCode(item: Pick<CodeItem, "x" | "y" | "size" | "lang" | "text" | "w">) {
  const char = item.size * 0.6;
  const pad = item.size * 0.7;
  const row = item.size * CODE_LINE;
  const text = item.text.replace(/\t/g, "    ");
  const width = Math.max(CODE_MIN_W, Math.min(item.w ?? PAGE_W, PAGE_W - item.x - 20));
  const gutter = (Math.max(2, String(text.split("\n").length).length) + 2) * char;
  const columns = Math.max(8, Math.floor((width - gutter - pad) / char));

  type Line = { number: number | null; pieces: Array<{ text: string; token: Token; column: number }> };
  const lines: Line[] = [{ number: 1, pieces: [] }];
  let number = 1;
  let column = 0;
  for (const { text: run, token } of highlight(text, item.lang)) {
    run.split("\n").forEach((part, i) => {
      if (i) { lines.push({ number: ++number, pieces: [] }); column = 0; }
      while (part) {
        // The rest of a long line continues below without a number, as editors do.
        if (column === columns) { lines.push({ number: null, pieces: [] }); column = 0; }
        const piece = part.slice(0, columns - column);
        lines.at(-1)!.pieces.push({ text: piece, token, column });
        column += piece.length;
        part = part.slice(piece.length);
      }
    });
  }
  const head = item.size * 1.9;
  const foot = item.size * 1.3;
  const top = item.y + head + pad * 0.6;
  return {
    char, pad, row, gutter, columns, lines, width, head, foot, count: number,
    /** Where the first character goes. */
    left: item.x + gutter, top,
    height: head + pad * 1.2 + Math.max(3, lines.length) * row + foot,
  };
}
