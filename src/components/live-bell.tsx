"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { NOTICE_EVENT, READ_EVENT, SYNC_EVENT, type LiveMessage, type Notice } from "@/lib/notifications";
import { toast } from "./toaster";

const emit = (name: string, detail: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));

/** The header bell. Holds one live connection per tab and rereads the list whenever it may have missed something. */
export function LiveBell({ initial }: { initial: number }) {
  const [count, setCount] = useState(initial);
  // Unread ids rather than a number, so a message delivered twice or out of order cannot miscount.
  const unread = useRef<Set<number> | null>(null);
  const seen = useRef(new Set<number>());
  /** Arrivals during a reread, which its older answer must not undo. */
  const during = useRef<Set<number> | null>(null);

  const readUpTo = useCallback((upTo: number) => {
    if (!unread.current) return setCount(0);
    for (const id of unread.current) if (id <= upTo) unread.current.delete(id);
    setCount(unread.current.size);
  }, []);

  useEffect(() => {
    let alive = true;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let beat: ReturnType<typeof setInterval> | undefined;
    let attempts = 0;
    let heard = 0;

    async function sync() {
      if (during.current) return;
      during.current = new Set();
      try {
        const res = await fetch("/api/notifications", { cache: "no-store" });
        if (!res.ok || !alive) return;
        const data = (await res.json()) as { items: Notice[]; unread: number[] };
        unread.current = new Set([...data.unread, ...during.current]);
        for (const item of data.items) seen.current.add(item.id);
        setCount(unread.current.size);
        emit(SYNC_EVENT, data.items);
      } catch { /* offline; the next reconnect tries again */ } finally {
        during.current = null;
      }
    }

    function receive(message: LiveMessage) {
      if (message.type === "read") {
        readUpTo(message.upTo);
        return emit(READ_EVENT, message.upTo);
      }
      const { item } = message;
      if (seen.current.has(item.id)) return;
      seen.current.add(item.id);
      during.current?.add(item.id);
      if (unread.current) {
        unread.current.add(item.id);
        setCount(unread.current.size);
      } else setCount((n) => n + 1);
      emit(NOTICE_EVENT, item);
      if (!document.hidden && location.pathname !== "/dashboard/notifications") toast(item.message);
    }

    async function connect() {
      clearTimeout(retry);
      if (!alive || (socket && socket.readyState <= WebSocket.OPEN)) return;
      let url: string | null = null;
      try {
        const res = await fetch("/api/notifications/ticket", { cache: "no-store" });
        if (res.status === 401) return;
        if (!res.ok) return again();
        ({ url } = (await res.json()) as { url: string | null });
      } catch {
        return again();
      }
      // Without a live service the bell still refreshes whenever the tab is returned to.
      if (!url || !alive || (socket && socket.readyState <= WebSocket.OPEN)) return;
      const next = new WebSocket(url);
      socket = next;
      next.onopen = () => {
        attempts = 0;
        heard = Date.now();
        void sync();
        clearInterval(beat);
        beat = setInterval(() => {
          // A connection that died silently, say after sleep, is dropped and reopened.
          if (Date.now() - heard > 70_000) return next.close();
          if (next.readyState === WebSocket.OPEN) next.send("ping");
        }, 30_000);
      };
      next.onmessage = (e) => {
        heard = Date.now();
        if (e.data !== "pong") receive(JSON.parse(e.data) as LiveMessage);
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
      void sync();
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
  }, [readUpTo]);

  // The list page marks things read in this tab.
  useEffect(() => {
    const read = (e: Event) => readUpTo((e as CustomEvent<number>).detail);
    window.addEventListener(READ_EVENT, read);
    return () => window.removeEventListener(READ_EVENT, read);
  }, [readUpTo]);

  return (
    <Link href="/dashboard/notifications" className="btn btn-ghost btn-sm relative" aria-label={count ? `Notifications, ${count} unread` : "Notifications"}>
      <Bell className="size-4" />
      {count > 0 && <span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-marker px-1 text-[0.625rem] leading-4 font-bold text-ink">{count > 9 ? "9+" : count}</span>}
    </Link>
  );
}
