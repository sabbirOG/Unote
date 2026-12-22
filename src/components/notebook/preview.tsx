import { LINE_H, PAGE_H, PAGE_W, wrapText, type NotebookPage } from "@/lib/notebook";

/** A page as SVG, so it can be shown without running anything in the browser. */
export function PagePreview({ page, label }: { page: NotebookPage; label: string }) {
  return (
    <svg viewBox={`0 0 ${PAGE_W} ${PAGE_H}`} role="img" aria-label={label} className="block w-full bg-[#fff]">
      {Array.from({ length: Math.floor(PAGE_H / LINE_H) - 1 }, (_, i) => <line key={i} x1="0" x2={PAGE_W} y1={(i + 2) * LINE_H} y2={(i + 2) * LINE_H} stroke="#e3e6f5" />)}
      {page.map((item, i) => {
        if (item.k === "t") {
          // No canvas on the server: estimate character width to wrap.
          const lines = wrapText(item.text, PAGE_W - item.x - 20, (s) => s.length * item.size * 0.52);
          return (
            <text key={i} x={item.x} y={item.y} fill={item.color} fontSize={item.size} dominantBaseline="text-before-edge" xmlSpace="preserve">
              {lines.map((l, j) => <tspan key={j} x={item.x} y={item.y + j * item.size * 1.35}>{l}</tspan>)}
            </text>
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
