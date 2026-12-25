import { ChevronLeft, ChevronRight, Star } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** `panel` is the large centred form used at the top of public pages. */
export function PageHeader({ panel, title, description, actions }: {
  panel?: boolean; title: string; description?: ReactNode; actions?: ReactNode;
}) {
  if (panel) {
    return (
      <div className="panel px-5 py-12 text-center sm:py-16">
        <h1 className="mx-auto max-w-4xl text-4xl font-semibold break-words sm:text-6xl">{title}</h1>
        {description && <p className="mx-auto mt-4 max-w-2xl text-balance text-muted sm:text-lg">{description}</p>}
        {actions && <div className="mt-7 flex flex-wrap justify-center gap-2">{actions}</div>}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl min-w-0">
        <h1 className="text-3xl font-semibold sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: {
  icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode;
}) {
  return (
    <div className="rounded-[2rem] border border-dashed border-line bg-surface px-6 py-14 text-center">
      {icon && <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-brand-soft text-brand">{icon}</div>}
      <h2 className="text-lg font-semibold">{title}</h2>
      {children && <p className="mx-auto mt-1 max-w-md text-sm text-muted">{children}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("inline-flex", className)} role="img" aria-label={`${value.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} aria-hidden className={cn("size-4", i <= Math.round(value) ? "fill-marker text-marker" : "text-ink/30")} />
      ))}
    </span>
  );
}

export function Pagination({ page, pages, href }: { page: number; pages: number; href: (p: number) => string }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pagination" className="mt-8 flex items-center justify-center gap-3">
      {page > 1
        ? <Link className="btn btn-secondary btn-sm" href={href(page - 1)}><ChevronLeft className="size-4" />Previous</Link>
        : <span className="btn btn-secondary btn-sm opacity-40"><ChevronLeft className="size-4" />Previous</span>}
      <span className="text-sm text-muted">Page {page} of {pages}</span>
      {page < pages
        ? <Link className="btn btn-secondary btn-sm" href={href(page + 1)}>Next<ChevronRight className="size-4" /></Link>
        : <span className="btn btn-secondary btn-sm opacity-40">Next<ChevronRight className="size-4" /></span>}
    </nav>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const palette = ["bg-brand text-white", "bg-ink text-white", "bg-marker text-ink", "bg-success text-white"];
  const tone = palette[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % palette.length];
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
  return <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold", tone, className)}>{initials}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  const tone = status === "approved" || status === "active" || status === "resolved"
    ? "bg-success-soft text-success"
    : status === "pending" || status === "open" ? "bg-marker/25 text-ink" : "bg-danger-soft text-danger";
  return <span className={cn("chip capitalize", tone)}>{status}</span>;
}
