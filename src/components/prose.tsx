import type { ReactNode } from "react";
import { PageHeader } from "./ui";

export function ProsePage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <article className="container-page pt-6">
      <PageHeader panel title={title} description={intro} />
      <div className="prose-page mx-auto max-w-3xl">{children}</div>
    </article>
  );
}
