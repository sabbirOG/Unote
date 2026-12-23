/** A minimal PDF with one JPEG per page: A4 wide, as tall as the picture needs. */
export function jpegPdf(images: { data: Uint8Array; width: number; height: number }[]) {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (chunk: string | Uint8Array) => {
    const bytes = typeof chunk === "string" ? enc.encode(chunk) : chunk;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, dict: string, stream?: Uint8Array | string) => {
    offsets[id] = length;
    push(`${id} 0 obj\n`);
    if (stream === undefined) push(`${dict}\n`);
    else {
      const bytes = typeof stream === "string" ? enc.encode(stream) : stream;
      push(`<< ${dict} /Length ${bytes.length} >>\nstream\n`);
      push(bytes);
      push("\nendstream\n");
    }
    push("endobj\n");
  };

  push("%PDF-1.4\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, `<< /Type /Pages /Count ${images.length} /Kids [${images.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`);
  images.forEach((img, i) => {
    const page = 3 + i * 3;
    const height = Math.round((595 * img.height) / img.width);
    object(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 ${height}] /Resources << /XObject << /I ${page + 2} 0 R >> >> /Contents ${page + 1} 0 R >>`);
    object(page + 1, "", `q 595 0 0 ${height} 0 0 cm /I Do Q`);
    object(page + 2, `/Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, img.data);
  });

  const xref = length;
  push(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (let id = 1; id < offsets.length; id++) push(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
