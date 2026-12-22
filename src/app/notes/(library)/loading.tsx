export default function Loading() {
  return (
    <div className="container-page py-8" role="status">
      <span className="sr-only">Loading…</span>
      <div className="skeleton h-9 w-64" />
      <div className="skeleton mt-3 h-4 w-40" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton h-64 rounded-xl" />)}
      </div>
    </div>
  );
}
