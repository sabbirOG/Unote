import type { ReactNode } from "react";

export function ProsePage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <article className="container-page prose-page max-w-3xl py-10">
      <h1 className="text-4xl font-semibold">{title}</h1>
      <p className="mt-3 text-lg">{intro}</p>
      {children}
    </article>
  );
}
