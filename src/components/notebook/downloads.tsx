"use client";

import { FileDown } from "lucide-react";
import type { NotebookPage } from "@/lib/notebook";
import { downloadPdf } from "./export";

export function DownloadNotebook({ pages, title }: { pages: NotebookPage[]; title: string }) {
  return (
    <button type="button" className="btn btn-primary" onClick={() => downloadPdf(pages, title, getComputedStyle(document.body).fontFamily)}>
      <FileDown className="size-4" />Download PDF
    </button>
  );
}
