import { z } from "zod";

// Every page is drawn in these units and scaled to the screen, so it looks the same everywhere (A4 shape).
export const PAGE_W = 1000;
export const PAGE_H = 1414;
export const LINE_H = 40;
export const MAX_PAGES = 30;
export const MAX_NOTEBOOK_BYTES = 2_000_000;

const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const coord = z.number().finite().min(-200).max(2000);

const stroke = z.object({
  k: z.literal("s"),
  marker: z.boolean(),
  color,
  size: z.number().min(1).max(80),
  /** x, y, pressure (0–100) repeated. */
  pts: z.array(coord).min(3).max(30_000).refine((p) => p.length % 3 === 0),
});
const typed = z.object({ k: z.literal("t"), x: coord, y: coord, color, size: z.number().min(10).max(80), text: z.string().min(1).max(5000) });

export const pageSchema = z.array(z.discriminatedUnion("k", [stroke, typed])).max(6000);
export const pagesSchema = z.array(pageSchema).min(1).max(MAX_PAGES);

export type Stroke = z.infer<typeof stroke>;
export type TextItem = z.infer<typeof typed>;
export type Item = Stroke | TextItem;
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
