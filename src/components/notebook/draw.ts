import { EDITOR_COLORS, FILE_NAMES, LANGUAGES, TOKEN_COLORS } from "@/lib/code";
import { isLocked, layoutCode, LINE_H, PAGE_H, PAGE_W, paperOf, wrapText, type CodeItem, type Item, type NotebookPage, type Paper, type Stroke, type TextItem } from "@/lib/notebook";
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

/** Where the writer is, while a block is being edited. Line and column count from 1. */
export type Cursor = { line: number; column: number };

export function paintCode(ctx: CanvasRenderingContext2D, item: CodeItem, cursor?: Cursor) {
  const box = layoutCode(item);
  const { x, y, size } = item;
  const c = EDITOR_COLORS;
  const small = size * 0.72;
  const bodyEnd = y + box.height - box.foot;
  ctx.fillStyle = c.bar;
  ctx.beginPath();
  ctx.roundRect(x, y, box.width, box.height, 14);
  ctx.fill();
  ctx.fillStyle = c.accent;
  ctx.beginPath();
  ctx.roundRect(x, bodyEnd, box.width, box.foot, [0, 0, 14, 14]);
  ctx.fill();
  ctx.fillStyle = c.body;
  ctx.fillRect(x, y + box.head, box.width, box.height - box.head - box.foot);

  // The open file's tab.
  const name = FILE_NAMES[item.lang];
  const tab = name.length * small * 0.6 + size * 1.6;
  ctx.fillStyle = c.body;
  ctx.beginPath();
  ctx.roundRect(x, y, tab, box.head, [14, 0, 0, 0]);
  ctx.fill();
  ctx.fillStyle = c.accent;
  ctx.fillRect(x + 14, y, tab - 14, 3);
  ctx.textBaseline = "middle";
  ctx.font = `400 ${small}px ${CODE_STACK}`;
  ctx.fillStyle = c.text;
  ctx.fillText(name, x + size * 0.8, y + box.head / 2);

  ctx.fillStyle = c.onAccent;
  ctx.fillText(LANGUAGES[item.lang], x + size * 0.8, bodyEnd + box.foot / 2);
  const place = cursor ? `Ln ${cursor.line}, Col ${cursor.column}` : `${box.count} ${box.count === 1 ? "line" : "lines"}`;
  ctx.textAlign = "right";
  ctx.fillText(place, x + box.width - size * 0.8, bodyEnd + box.foot / 2);

  ctx.font = `400 ${size}px ${CODE_STACK}`;
  let current = 0;
  box.lines.forEach((line, i) => {
    current = line.number ?? current;
    const middle = box.top + (i + 0.5) * box.row;
    if (cursor?.line === current) {
      ctx.fillStyle = c.line;
      ctx.fillRect(x, middle - box.row / 2, box.width, box.row);
    }
    if (line.number) {
      ctx.fillStyle = cursor?.line === line.number ? c.numberActive : c.number;
      ctx.textAlign = "right";
      ctx.fillText(String(line.number), box.left - box.char, middle);
    }
    ctx.textAlign = "left";
    for (const piece of line.pieces) {
      ctx.fillStyle = TOKEN_COLORS[piece.token];
      ctx.fillText(piece.text, box.left + piece.column * box.char, middle);
    }
  });
  ctx.textAlign = "left";
  if (cursor && !item.locked) paintGrip(ctx, x + box.width, y + box.height / 2);
}

/** The handle on the right edge that changes a code window's width. */
function paintGrip(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = EDITOR_COLORS.accent;
  ctx.beginPath();
  ctx.roundRect(x - 5, y - 26, 10, 52, 5);
  ctx.fill();
}

function paintPadlock(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.setLineDash([]);
  ctx.fillStyle = "#16171d";
  ctx.beginPath();
  ctx.arc(x, y, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ctx.fillStyle = "#ffc72e";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y - 3, 4.5, Math.PI, 0);
  ctx.stroke();
  ctx.fillRect(x - 7.5, y - 2, 15, 10);
}

let ruler: CanvasRenderingContext2D | undefined;
/** The lines of a text item and the space they take. */
export function layoutText(item: TextItem) {
  const ctx = (ruler ??= document.createElement("canvas").getContext("2d")!);
  ctx.font = textFont(item);
  const measure = (s: string) => ctx.measureText(s).width;
  const lines = wrapText(item.text, PAGE_W - item.x - 20, measure);
  const row = item.size * 1.35;
  const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = ctx.measureText("x");
  return { lines, row, baseline: (row - ascent - descent) / 2 + ascent, width: Math.max(...lines.map(measure)), height: lines.length * row };
}

export function paintItem(ctx: CanvasRenderingContext2D, item: Item) {
  if (item.k === "p") return;
  if (item.k === "s") return paintStroke(ctx, item);
  if (item.k === "c") return paintCode(ctx, item);
  const box = layoutText(item);
  ctx.fillStyle = item.color;
  ctx.font = textFont(item);
  ctx.textBaseline = "alphabetic";
  box.lines.forEach((line, i) => ctx.fillText(line, item.x, item.y + i * box.row + box.baseline));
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

export type Bounds = { x: number; y: number; width: number; height: number };
export function boundsOf(item: Item): Bounds | null {
  if (item.k === "p") return null;
  if (item.k === "s") {
    const xs = item.pts.filter((_, i) => i % 3 === 0);
    const ys = item.pts.filter((_, i) => i % 3 === 1);
    // Not spread into Math.min: a long stroke has more points than a call may have arguments.
    const low = (v: number[]) => v.reduce((a, b) => Math.min(a, b)) - item.size / 2;
    const high = (v: number[]) => v.reduce((a, b) => Math.max(a, b)) + item.size / 2;
    return { x: low(xs), y: low(ys), width: high(xs) - low(xs), height: high(ys) - low(ys) };
  }
  const { width, height } = item.k === "c" ? layoutCode(item) : layoutText(item);
  return { x: item.x, y: item.y, width, height };
}
export const overlaps = (a: Bounds, b: Bounds) => a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

/** Outlines around selected things, and the box being dragged to select more. */
export function paintSelection(ctx: CanvasRenderingContext2D, items: Item[], dragged?: Bounds) {
  ctx.save();
  ctx.lineWidth = 2.5;
  for (const item of items) {
    ctx.setLineDash([9, 6]);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = isLocked(item) ? "#16171d" : "#f07b00";
    const b = boundsOf(item);
    if (!b) continue;
    ctx.beginPath();
    ctx.roundRect(b.x - 7, b.y - 7, b.width + 14, b.height + 14, 8);
    ctx.stroke();
    if (isLocked(item)) paintPadlock(ctx, Math.min(PAGE_W - 20, b.x + b.width + 6), Math.max(20, b.y - 6));
    else if (item.k === "c" && items.length === 1) paintGrip(ctx, b.x + b.width, b.y + b.height / 2);
  }
  if (dragged) {
    ctx.setLineDash([9, 6]);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#f07b00";
    ctx.fillStyle = "#ffb81c33";
    ctx.fillRect(dragged.x, dragged.y, dragged.width, dragged.height);
    ctx.strokeRect(dragged.x, dragged.y, dragged.width, dragged.height);
  }
  ctx.restore();
}

/** True when the point (page units) is on the item. */
export function hits(item: Item, x: number, y: number, radius: number) {
  if (item.k === "p") return false;
  if (item.k !== "s") return overlaps(boundsOf(item)!, { x: x - radius, y: y - radius, width: radius * 2, height: radius * 2 });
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
