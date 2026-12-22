import { LINE_H, PAGE_H, PAGE_W, wrapText, type Item, type NotebookPage, type Stroke } from "@/lib/notebook";

export function paintPaper(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  ctx.strokeStyle = "#e3e6f5";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = LINE_H * 2; y < PAGE_H; y += LINE_H) {
    ctx.moveTo(0, y);
    ctx.lineTo(PAGE_W, y);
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
      // 50 is the neutral pressure reported for mice and fingers.
      ctx.lineWidth = s.size * (0.4 + (p[i + 2] / 100) * 1.2);
      ctx.beginPath();
      ctx.moveTo(p[i - 3], p[i - 2]);
      ctx.lineTo(p[i], p[i + 1]);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

export function paintItem(ctx: CanvasRenderingContext2D, item: Item, font: string) {
  if (item.k === "s") return paintStroke(ctx, item);
  ctx.fillStyle = item.color;
  ctx.font = `${item.size}px ${font}`;
  ctx.textBaseline = "top";
  wrapText(item.text, PAGE_W - item.x - 20, (s) => ctx.measureText(s).width)
    .forEach((line, i) => ctx.fillText(line, item.x, item.y + i * item.size * 1.35));
}

export function paintPage(ctx: CanvasRenderingContext2D, page: NotebookPage, font: string) {
  paintPaper(ctx);
  for (const item of page) paintItem(ctx, item, font);
}

/** True when the point (page units) is on the item. */
export function hits(item: Item, x: number, y: number, radius: number) {
  if (item.k === "t") {
    const lines = item.text.split("\n");
    const width = Math.min(PAGE_W - item.x, Math.max(...lines.map((l) => l.length)) * item.size * 0.55);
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
