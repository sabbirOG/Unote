import { Search } from "lucide-react";

export function AdminSearch({ action, q, hidden, placeholder }: { action: string; q?: string; hidden?: Record<string, string>; placeholder: string }) {
  return (
    <form action={action} role="search" className="flex max-w-md gap-2">
      {Object.entries(hidden ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <input type="search" name="q" defaultValue={q} className="field" placeholder={placeholder} aria-label={placeholder} />
      <button className="btn btn-secondary" aria-label="Search"><Search className="size-4" /></button>
    </form>
  );
}
