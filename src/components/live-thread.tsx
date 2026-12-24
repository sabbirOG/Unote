"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { useLive } from "./use-live";

/** Redraws the discussion when someone else comments or reviews. What is being typed stays. */
export function LiveThread({ noteId }: { noteId: string }) {
  const router = useRouter();
  const connected = useRef(false);
  useLive(`/api/notifications/ticket?note=${noteId}`, () => router.refresh(), (reason) => {
    // The page is fresh on first load; later connections may have missed something.
    if (reason === "wake" || connected.current) router.refresh();
    connected.current = true;
  });
  return null;
}
