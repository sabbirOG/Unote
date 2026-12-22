import Link from "next/link";
import { plural } from "@/lib/utils";
import type { NotebookCardData } from "@/server/queries";
import { PagePreview } from "./preview";

export function NotebookGrid({ notebooks }: { notebooks: NotebookCardData[] }) {
  return (
    <ul className="grid grid-cols-2 gap-4 md:grid-cols-4 2xl:grid-cols-6">
      {notebooks.map((n) => (
        <li key={n.id}>
          <Link href={`/notebook/${n.id}`} className="card block h-full overflow-hidden hover:border-marker">
            <div className="border-b border-line"><PagePreview page={n.pages[0]} label={`First page of ${n.title}`} /></div>
            <span className="block p-3">
              <span className="block truncate font-semibold">{n.title}</span>
              <span className="block text-xs text-muted">{[n.author, n.university, plural(n.pages.length, "page")].filter(Boolean).join(" · ")}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
