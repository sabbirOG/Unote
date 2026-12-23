import { EDITOR_COLORS as C, FILE_NAMES, LANGUAGES, TOKEN_COLORS } from "@/lib/code";
import { layoutCode, LINE_H, PAGE_H, PAGE_W, paperOf, type CodeItem, type NotebookPage, type Paper } from "@/lib/notebook";
import { CODE_STACK, textStack } from "./fonts";

function PaperLines({ paper }: { paper: Paper }) {
  if (paper === "plain") return null;
  const steps = (max: number, from = 1) => Array.from({ length: Math.ceil(max / LINE_H) - from }, (_, i) => (i + from) * LINE_H);
  if (paper === "dots") return <path d={steps(PAGE_H).flatMap((y) => steps(PAGE_W).map((x) => `M${x} ${y}h0`)).join("")} stroke="#c3c8dc" strokeWidth="3" strokeLinecap="round" />;
  const rows = steps(PAGE_H, paper === "grid" ? 1 : 2).map((y) => `M0 ${y}H${PAGE_W}`);
  const columns = paper === "grid" ? steps(PAGE_W).map((x) => `M${x} 0V${PAGE_H}`) : [];
  return <path d={[...rows, ...columns].join("")} stroke="#e3e6f5" />;
}

/** Mirrors paintCode in draw.ts. */
function CodeWindow({ item }: { item: CodeItem }) {
  const box = layoutCode(item);
  const { x, y, size } = item;
  const right = x + box.width;
  const bottom = y + box.height;
  const bodyEnd = bottom - box.foot;
  const small = size * 0.72;
  const name = FILE_NAMES[item.lang];
  const tab = name.length * small * 0.6 + size * 1.6;
  return (
    <g fontFamily={CODE_STACK} dominantBaseline="central">
      <rect x={x} y={y} width={box.width} height={box.height} rx="14" fill={C.bar} />
      <path d={`M${x} ${bodyEnd}H${right}V${bottom - 14}a14 14 0 0 1 -14 14H${x + 14}a14 14 0 0 1 -14 -14Z`} fill={C.accent} />
      <rect x={x} y={y + box.head} width={box.width} height={box.height - box.head - box.foot} fill={C.body} />
      <path d={`M${x + 14} ${y}H${x + tab}V${y + box.head}H${x}V${y + 14}a14 14 0 0 1 14 -14Z`} fill={C.body} />
      <rect x={x + 14} y={y} width={tab - 14} height="3" fill={C.accent} />
      <g fontSize={small}>
        <text x={x + size * 0.8} y={y + box.head / 2} fill={C.text}>{name}</text>
        <text x={x + size * 0.8} y={bodyEnd + box.foot / 2} fill={C.onAccent}>{LANGUAGES[item.lang]}</text>
        <text x={right - size * 0.8} y={bodyEnd + box.foot / 2} fill={C.onAccent} textAnchor="end">{`${box.count} ${box.count === 1 ? "line" : "lines"}`}</text>
      </g>
      <g fontSize={size}>
        {/* Numbers are left out of selections, so readers can copy just the code. */}
        <g fill={C.number} textAnchor="end" aria-hidden="true" style={{ userSelect: "none" }}>
          {box.lines.map((line, i) => line.number && <text key={i} x={box.left - box.char} y={box.top + (i + 0.5) * box.row}>{line.number}</text>)}
        </g>
        <text xmlSpace="preserve">
          {box.lines.flatMap((line, i) => line.pieces.map((p, k) => (
            <tspan key={`${i}-${k}`} x={box.left + p.column * box.char} y={box.top + (i + 0.5) * box.row} fill={TOKEN_COLORS[p.token]}>{p.text}</tspan>
          )))}
        </text>
      </g>
    </g>
  );
}

/** A page as SVG, so it can be shown without running anything in the browser. */
export function PagePreview({ page, label }: { page: NotebookPage; label: string }) {
  return (
    <svg viewBox={`0 0 ${PAGE_W} ${PAGE_H}`} role="img" aria-label={label} className="block w-full bg-[#fff]">
      <PaperLines paper={paperOf(page)} />
      {page.map((item, i) => {
        if (item.k === "p") return null;
        if (item.k === "t") {
          return (
            <foreignObject key={i} x={item.x} y={item.y} width={PAGE_W - item.x - 20} height={PAGE_H} style={{ overflow: "visible", pointerEvents: "none" }}>
              <div style={{ color: item.color, fontSize: item.size, fontFamily: textStack(item), fontWeight: item.bold ? 700 : 400, fontStyle: item.italic ? "italic" : "normal", lineHeight: 1.35, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                <span style={{ pointerEvents: "auto" }}>{item.text}</span>
              </div>
            </foreignObject>
          );
        }
        if (item.k === "c") return <CodeWindow key={i} item={item} />;
        const p = item.pts;
        let d = `M${p[0]} ${p[1]}`;
        for (let k = 0; k < p.length; k += 3) d += `L${p[k]} ${p[k + 1]}`;
        return <path key={i} d={d} fill="none" stroke={item.color} strokeWidth={item.size} strokeLinecap="round" strokeLinejoin="round" opacity={item.marker ? 0.35 : 1} />;
      })}
    </svg>
  );
}
