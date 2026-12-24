"use client";

import { useEffect, useRef } from "react";
import type { LiveMessage } from "@/lib/notifications";

/**
 * Keeps one live connection open and reconnects by itself. `onCatchUp` runs whenever something may
 * have been missed: on connecting, on returning to the tab and on coming back online.
 */
export function useLive(ticket: string, onMessage: (message: LiveMessage) => void, onCatchUp: (reason: "open" | "wake") => void) {
  const handlers = useRef({ onMessage, onCatchUp });
  useEffect(() => { handlers.current = { onMessage, onCatchUp }; });

  useEffect(() => {
    let alive = true;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let beat: ReturnType<typeof setInterval> | undefined;
    let attempts = 0;
    let heard = 0;
    const busy = () => socket !== null && socket.readyState <= WebSocket.OPEN;

    async function connect() {
      clearTimeout(retry);
      if (!alive || busy()) return;
      let url: string | null = null;
      try {
        const res = await fetch(ticket, { cache: "no-store" });
        if (res.status === 401 || res.status === 404) return;
        if (!res.ok) return again();
        ({ url } = (await res.json()) as { url: string | null });
      } catch {
        return again();
      }
      // Without a live service, pages still catch up whenever the tab is returned to.
      if (!url || !alive || busy()) return;
      const next = new WebSocket(url);
      socket = next;
      next.onopen = () => {
        attempts = 0;
        heard = Date.now();
        handlers.current.onCatchUp("open");
        clearInterval(beat);
        beat = setInterval(() => {
          // A connection that died silently, say after sleep, is dropped and reopened.
          if (Date.now() - heard > 70_000) return next.close();
          if (next.readyState === WebSocket.OPEN) next.send("ping");
        }, 30_000);
      };
      next.onmessage = (e) => {
        heard = Date.now();
        if (e.data !== "pong") handlers.current.onMessage(JSON.parse(e.data) as LiveMessage);
      };
      next.onclose = () => {
        if (socket !== next) return;
        socket = null;
        clearInterval(beat);
        again();
      };
    }

    function again() {
      if (!alive) return;
      clearTimeout(retry);
      // Backs off, with some spread so many tabs do not return at the same instant.
      retry = setTimeout(connect, Math.min(30_000, 500 * 2 ** attempts++) * (0.7 + Math.random() * 0.6));
    }

    function wake() {
      if (document.hidden) return;
      attempts = 0;
      handlers.current.onCatchUp("wake");
      void connect();
    }

    void connect();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      alive = false;
      clearTimeout(retry);
      clearInterval(beat);
      socket?.close();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, [ticket]);
}
