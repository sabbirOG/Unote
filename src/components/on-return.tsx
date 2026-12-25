"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Looks again whenever someone comes back to this tab, in case the live message did not arrive. */
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    const look = () => { if (!document.hidden) router.refresh(); };
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [router]);
  return null;
}
