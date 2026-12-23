import { LANGUAGES, TOKEN_COLORS } from "@/lib/code";
import { CODE_LINE, CODE_PAD, layoutCode, LINE_H, PAGE_H, PAGE_W, paperOf, wrapText, type NotebookPage, type Paper } from "@/lib/notebook";
import { CODE_STACK, textStack } from "./fonts";

function PaperLines({ paper }: { paper: Paper }) {
  if (paper === "plain") return null;
  const steps = (max: number, from = 1) => Array.from({ length: Math.ceil(max / LINE_H) - from }, (_, i) => (i + from) * LINE_H);
  if (paper === "dots") return <path d={steps(PAGE_H).flatMap((y) => steps(PAGE_W).map((x) => `M${x} ${y}h0`)).join("")} stroke="#c3c8dc" strokeWidth="3" strokeLinecap="round" />;
  const rows = steps(PAGE_H, paper === "grid" ? 1 : 2).map((y) => `M0 ${y}H${PAGE_W}`);
  const columns = paper === "grid" ? steps(PAGE_W).map((x) => `M${x} 0V${PAGE_H}`) : [];
  return <path d={[...rows, ...columns].join("")} stroke="#e3e6f5" />;
}

/** A page as SVG, so it can be shown without running anything in the browser. */
export function PagePreview({ page, label }: { page: NotebookPage; label: string }) {
  return (
    <svg viewBox={`0 0 ${PAGE_W} ${PAGE_H}`} role="img" aria-label={label} className="block w-full bg-[#fff]">
      <PaperLines paper={paperOf(page)} />
      {page.map((item, i) => {
        if (item.k === "p") return null;
        if (item.k === "t") {
          // No canvas on the server: estimate character width to wrap.
          const lines = wrapText(item.text, PAGE_W - item.x - 20, (s) => s.length * item.size * 0.52);
          return (
            <text key={i} fill={item.color} fontSize={item.size} fontFamily={textStack(item)} fontWeight={item.bold ? 700 : 400} fontStyle={item.italic ? "italic" : undefined} dominantBaseline="text-before-edge" xmlSpace="preserve">
              {lines.map((l, j) => <tspan key={j} x={item.x} y={item.y + j * item.size * 1.35}>{l}</tspan>)}
            </text>
          );
        }
        if (item.k === "c") {
          const box = layoutCode(item);
          return (
            <g key={i} fontFamily={CODE_STACK} dominantBaseline="text-before-edge">
              <rect x={item.x} y={item.y} width={box.width} height={box.height} rx="16" fill="#16171d" />
              <text x={item.x + CODE_PAD} y={item.y + CODE_PAD * 0.7} fontSize={item.size * 0.7} fontWeight="600" fill="#ffc72e">{LANGUAGES[item.lang]}</text>
              <text fontSize={item.size} xmlSpace="preserve">
                {box.lines.flatMap((line, j) => line.map((p, k) => (
                  <tspan key={`${j}-${k}`} x={item.x + CODE_PAD + p.column * box.char} y={item.y + box.head + CODE_PAD * 0.6 + j * item.size * CODE_LINE} fill={TOKEN_COLORS[p.token]}>{p.text}</tspan>
                )))}
              </text>
            </g>
          );
        }
        const p = item.pts;
        let d = `M${p[0]} ${p[1]}`;
        for (let k = 0; k < p.length; k += 3) d += `L${p[k]} ${p[k + 1]}`;
        return <path key={i} d={d} fill="none" stroke={item.color} strokeWidth={item.size} strokeLinecap="round" strokeLinejoin="round" opacity={item.marker ? 0.35 : 1} />;
      })}
    </svg>
  );
}
