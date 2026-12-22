import { PDFDocument } from "pdf-lib";

/** Checks that the bytes really are what the extension claims. */
export async function inspectFile(data: Buffer, ext: string): Promise<{ ok: boolean; pageCount: number | null }> {
  const fail = { ok: false, pageCount: null };
  if (data.length === 0) return fail;

  if (ext === "pdf") {
    if (!data.subarray(0, 1024).includes("%PDF-")) return fail;
    const pageCount = await PDFDocument.load(data, { ignoreEncryption: true, updateMetadata: false })
      .then((doc) => doc.getPageCount(), () => null);
    return { ok: true, pageCount };
  }

  if (ext === "docx" || ext === "pptx" || ext === "xlsx") {
    const folder = ext === "docx" ? "word/" : ext === "pptx" ? "ppt/" : "xl/";
    const isZip = data.readUInt32LE(0) === 0x04034b50;
    return { ok: isZip && data.includes("[Content_Types].xml") && data.includes(folder), pageCount: null };
  }

  if (ext === "txt" || ext === "md") {
    if (data.includes(0)) return fail;
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(data);
      return { ok: true, pageCount: null };
    } catch {
      return fail;
    }
  }
  return fail;
}
