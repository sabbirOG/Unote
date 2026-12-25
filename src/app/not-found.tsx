import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container-page pt-6"><div className="panel px-4 py-24 text-center">
      <p className="text-sm font-semibold text-muted">404</p>
      <h1 className="mt-2 text-3xl font-semibold">This page is not in the library</h1>
      <p className="mt-2 text-muted">It may have been removed, or the address has a typo.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link className="btn btn-primary" href="/notes">Browse resources</Link>
        <Link className="btn btn-secondary" href="/">Go home</Link>
      </div>
    </div></div>
  );
}
