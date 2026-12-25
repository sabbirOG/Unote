"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="container-page pt-6"><div className="panel px-4 py-24 text-center">
      <p className="text-sm font-semibold text-muted">Something went wrong</p>
      <h1 className="mt-2 text-3xl font-semibold">We could not load this page</h1>
      <p className="mt-2 text-muted">Try again. If it keeps happening, the service may be temporarily unavailable.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button className="btn btn-primary" onClick={reset}>Try again</button>
        <Link className="btn btn-secondary" href="/">Go home</Link>
      </div>
    </div></div>
  );
}
