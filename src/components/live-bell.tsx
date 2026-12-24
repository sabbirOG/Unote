"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { NOTICE_EVENT, READ_EVENT, SYNC_EVENT, type LiveMessage, type Notice } from "@/lib/notifications";
import { toast } from "./toaster";
import { useLive } from "./use-live";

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

  const sync = useCallback(async () => {
    if (during.current) return;
    during.current = new Set();
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { items: Notice[]; unread: number[] };
      unread.current = new Set([...data.unread, ...during.current]);
      for (const item of data.items) seen.current.add(item.id);
      setCount(unread.current.size);
      emit(SYNC_EVENT, data.items);
    } catch { /* offline; the next reconnect tries again */ } finally {
      during.current = null;
    }
  }, []);

  const receive = useCallback((message: LiveMessage) => {
    if (message.type === "read") {
      readUpTo(message.upTo);
      return emit(READ_EVENT, message.upTo);
    }
    if (message.type !== "new") return;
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
  }, [readUpTo]);

  useLive("/api/notifications/ticket", receive, () => void sync());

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
