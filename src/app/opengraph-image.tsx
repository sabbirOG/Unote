import { ImageResponse } from "next/og";

export const alt = "NoteforNotes — academic notes, shared well";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 90, background: "#faf9f5", color: "#16171d" }}>
        <div style={{ fontSize: 36, fontWeight: 800, letterSpacing: 1 }}>NoteforNotes</div>
        <div style={{ fontSize: 76, fontWeight: 700, marginTop: 36, lineHeight: 1.15 }}>Good notes deserve a second reader.</div>
        <div style={{ width: 240, height: 14, background: "#f5c542", marginTop: 40 }} />
      </div>
    ),
    size,
  );
}
