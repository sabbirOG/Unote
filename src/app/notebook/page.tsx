import { PenLine } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { NotebookGrid } from "@/components/notebook/grid";
import { EmptyState, PageHeader } from "@/components/ui";
import { selectNotebooks } from "@/server/queries";

export const metadata: Metadata = { title: "Notebook", description: "Write with a pen, finger, mouse or keyboard, download your pages, or publish them.", alternates: { canonical: "/notebook" } };

export default async function NotebookGallery() {
  const list = await selectNotebooks();
  return (
    <div className="container-page pt-6">
      <PageHeader panel title="Write it by hand, or type it" description="Use a stylus, finger, mouse or keyboard. Download your pages, or publish them for others to read."
        actions={<Link href="/notebook/new" className="btn btn-primary min-h-12 px-6"><PenLine className="size-4" />Start writing</Link>} />
      <h2 className="mt-10 mb-4 text-3xl font-semibold">Published notebooks</h2>
      {list.length ? <NotebookGrid notebooks={list} /> : <EmptyState title="Nothing published yet" />}
    </div>
  );
}
