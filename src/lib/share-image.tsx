import { ImageResponse } from "next/og";

export const shareSize = { width: 1200, height: 630 };

/** The picture shown when a page is shared: what it is, its name, and where it belongs. */
export function shareImage({ label, title, footer, big }: { label: string; title: string; footer: string; big?: string }) {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "70px 80px 60px", background: "linear-gradient(#ffe795, #ffd450)", color: "#16171d", position: "relative", overflow: "hidden" }}>
        {big && <div style={{ position: "absolute", left: 70, bottom: -70, fontSize: 260, fontWeight: 800, letterSpacing: -12, color: "#ffc72e", whiteSpace: "nowrap" }}>{big}</div>}
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 32, fontWeight: 700 }}><span>NotesforNotes</span><span>{label}</span></div>
        <div style={{ display: "flex", fontSize: title.length > 60 ? 62 : 80, fontWeight: 700, lineHeight: 1.12, letterSpacing: -2 }}>{title.length > 110 ? `${title.slice(0, 109)}…` : title}</div>
        <div style={{ display: "flex", fontSize: 34, fontWeight: 600 }}>{footer}</div>
      </div>
    ),
    shareSize,
  );
}
