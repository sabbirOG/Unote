import { LANGUAGES, TOKEN_COLORS } from "@/lib/code";
import { CODE_LINE, CODE_PAD, layoutCode, LINE_H, PAGE_H, PAGE_W, paperOf, wrapText, type CodeItem, type Item, type NotebookPage, type Paper, type Stroke } from "@/lib/notebook";
import { CODE_STACK, textFont } from "./fonts";

function paintPaper(ctx: CanvasRenderingContext2D, paper: Paper) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  if (paper === "dots") {
    ctx.fillStyle = "#c3c8dc";
    for (let y = LINE_H; y < PAGE_H; y += LINE_H) for (let x = LINE_H; x < PAGE_W; x += LINE_H) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    return;
  }
  if (paper === "plain") return;
  ctx.strokeStyle = "#e3e6f5";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = paper === "grid" ? LINE_H : LINE_H * 2; y < PAGE_H; y += LINE_H) {
    ctx.moveTo(0, y);
    ctx.lineTo(PAGE_W, y);
  }
  if (paper === "grid") {
    for (let x = LINE_H; x < PAGE_W; x += LINE_H) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, PAGE_H);
    }
  }
  ctx.stroke();
}

function paintStroke(ctx: CanvasRenderingContext2D, s: Stroke) {
  const p = s.pts;
  ctx.strokeStyle = ctx.fillStyle = s.color;
  ctx.lineCap = ctx.lineJoin = "round";
  if (p.length === 3) {
    ctx.beginPath();
    ctx.arc(p[0], p[1], s.size / 2, 0, Math.PI * 2);
    ctx.globalAlpha = s.marker ? 0.35 : 1;
    ctx.fill();
  } else if (s.marker) {
    // One path, so the highlight does not darken where its own segments overlap.
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = s.size;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 3; i < p.length; i += 3) ctx.lineTo(p[i], p[i + 1]);
    ctx.stroke();
  } else {
    for (let i = 3; i < p.length; i += 3) {
      // 50 is the neutral pressure reported for mice, fingers and shapes.
      ctx.lineWidth = s.size * (0.4 + (p[i + 2] / 100) * 1.2);
      ctx.beginPath();
      ctx.moveTo(p[i - 3], p[i - 2]);
      ctx.lineTo(p[i], p[i + 1]);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

function paintCode(ctx: CanvasRenderingContext2D, item: CodeItem) {
  const box = layoutCode(item);
  ctx.fillStyle = "#16171d";
  ctx.beginPath();
  ctx.roundRect(item.x, item.y, box.width, box.height, 16);
  ctx.fill();
  ctx.textBaseline = "top";
  ctx.font = `600 ${item.size * 0.7}px ${CODE_STACK}`;
  ctx.fillStyle = "#ffc72e";
  ctx.fillText(LANGUAGES[item.lang], item.x + CODE_PAD, item.y + CODE_PAD * 0.7);
  ctx.font = `400 ${item.size}px ${CODE_STACK}`;
  box.lines.forEach((line, i) => {
    for (const piece of line) {
      ctx.fillStyle = TOKEN_COLORS[piece.token];
      ctx.fillText(piece.text, item.x + CODE_PAD + piece.column * box.char, item.y + box.head + CODE_PAD * 0.6 + i * item.size * CODE_LINE);
    }
  });
}

export function paintItem(ctx: CanvasRenderingContext2D, item: Item) {
  if (item.k === "p") return;
  if (item.k === "s") return paintStroke(ctx, item);
  if (item.k === "c") return paintCode(ctx, item);
  ctx.fillStyle = item.color;
  ctx.font = textFont(item);
  ctx.textBaseline = "top";
  wrapText(item.text, PAGE_W - item.x - 20, (s) => ctx.measureText(s).width)
    .forEach((line, i) => ctx.fillText(line, item.x, item.y + i * item.size * 1.35));
}

export function paintPage(ctx: CanvasRenderingContext2D, page: NotebookPage) {
  paintPaper(ctx, paperOf(page));
  for (const item of page) paintItem(ctx, item);
}

/** Loads the fonts a page needs. A canvas does not wait for fonts by itself. Resolves to true if anything was missing. */
export async function loadFonts(page: NotebookPage) {
  const missing = page.flatMap((item) => {
    if (item.k !== "t" && item.k !== "c") return [];
    const font = item.k === "t" ? textFont(item) : `400 ${item.size}px ${CODE_STACK}`;
    return document.fonts.check(font, item.text) ? [] : [document.fonts.load(font, item.text)];
  });
  await Promise.allSettled(missing);
  return missing.length > 0;
}

/** True when the point (page units) is on the item. */
export function hits(item: Item, x: number, y: number, radius: number) {
  if (item.k === "p") return false;
  if (item.k === "c") {
    const box = layoutCode(item);
    return x >= item.x - radius && x <= item.x + box.width + radius && y >= item.y - radius && y <= item.y + box.height + radius;
  }
  if (item.k === "t") {
    const available = PAGE_W - item.x - 20;
    const lines = wrapText(item.text, available, (s) => s.length * item.size * 0.55);
    const width = Math.min(available, Math.max(...lines.map((l) => l.length)) * item.size * 0.55);
    return x >= item.x - radius && x <= item.x + width + radius && y >= item.y - radius && y <= item.y + lines.length * item.size * 1.35 + radius;
  }
  const p = item.pts;
  const reach = radius + item.size / 2;
  for (let i = 0; i < p.length; i += 3) {
    const j = Math.max(0, i - 3);
    const dx = p[i] - p[j], dy = p[i + 1] - p[j + 1];
    const t = dx || dy ? Math.max(0, Math.min(1, ((x - p[j]) * dx + (y - p[j + 1]) * dy) / (dx * dx + dy * dy))) : 0;
    if (Math.hypot(x - p[j] - t * dx, y - p[j + 1] - t * dy) <= reach) return true;
  }
  return false;
}

export const SHAPES = { line: "Line", arrow: "Arrow", rect: "Rectangle", ellipse: "Circle", triangle: "Triangle" } as const;
export type Shape = keyof typeof SHAPES;

/** A shape is stored as an ordinary stroke, so erasing, moving and exporting need nothing special. */
export function shapePoints(shape: Shape, x0: number, y0: number, x1: number, y1: number): number[] {
  const corners = (...c: Array<[number, number]>) => c.flatMap(([x, y]) => [Math.round(x), Math.round(y), 50]);
  if (shape === "rect") return corners([x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]);
  if (shape === "triangle") return corners([(x0 + x1) / 2, y0], [x1, y1], [x0, y1], [(x0 + x1) / 2, y0]);
  if (shape === "ellipse") {
    return corners(...Array.from({ length: 65 }, (_, i): [number, number] => {
      const a = (i / 64) * Math.PI * 2;
      return [(x0 + x1) / 2 + (Math.cos(a) * (x1 - x0)) / 2, (y0 + y1) / 2 + (Math.sin(a) * (y1 - y0)) / 2];
    }));
  }
  if (shape === "line") return corners([x0, y0], [x1, y1]);
  const angle = Math.atan2(y1 - y0, x1 - x0);
  const head = Math.min(36, Math.hypot(x1 - x0, y1 - y0) / 2);
  const wing = (turn: number): [number, number] => [x1 - Math.cos(angle + turn) * head, y1 - Math.sin(angle + turn) * head];
  return corners([x0, y0], [x1, y1], wing(0.5), [x1, y1], wing(-0.5));
}
