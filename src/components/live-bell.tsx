"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { GONE_EVENT, isGone, NOTICE_EVENT, READ_EVENT, SYNC_EVENT, type Gone, type LiveMessage, type Notice } from "@/lib/notifications";
import { markNotificationRead, markNotificationsRead } from "@/server/actions/notifications";
import { DeleteAll, NoticeRow } from "./notice-row";
import { toast } from "./toaster";
import { useLive } from "./use-live";

const emit = (name: string, detail: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));

/** The header bell. Holds one live connection per tab and rereads the list whenever it may have missed something. */
export function LiveBell({ initial }: { initial: number }) {
  const [count, setCount] = useState(initial);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notice[] | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const router = useRouter();
  // Unread ids rather than a number, so a message delivered twice or out of order cannot miscount.
  const unread = useRef<Set<number> | null>(null);
  const seen = useRef(new Set<number>());
  /** Arrivals during a reread, which its older answer must not undo. */
  const during = useRef<Set<number> | null>(null);

  const readOne = useCallback((id: number) => {
    unread.current?.delete(id);
    setCount((n) => (unread.current ? unread.current.size : Math.max(0, n - 1)));
    setItems((list) => list && list.map((i) => (i.id === id ? { ...i, read: true } : i)));
  }, []);

  const readUpTo = useCallback((upTo: number) => {
    setItems((list) => list && list.map((i) => (i.id <= upTo ? { ...i, read: true } : i)));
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
      setItems(data.items);
      emit(SYNC_EVENT, data.items);
    } catch { /* offline; the next reconnect tries again */ } finally {
      during.current = null;
    }
  }, []);

  const receive = useCallback((message: LiveMessage) => {
    if (message.type === "verified") return router.refresh();
    if (message.type === "read-one") return readOne(message.id);
    if (message.type === "gone") return emit(GONE_EVENT, message.what);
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
    setItems((list) => list && [item, ...list].slice(0, 50));
    if (!document.hidden && location.pathname !== "/dashboard/notifications") toast(item.message);
  }, [readUpTo, readOne, router]);

  useLive("/api/notifications/ticket", receive, () => void sync());

  // Deleted here, on the list page or on another device.
  useEffect(() => {
    const drop = (e: Event) => {
      const what = (e as CustomEvent<Gone>).detail;
      setItems((list) => list && list.filter((i) => !isGone(i.id, what)));
      if (!unread.current) return void sync();
      for (const id of unread.current) if (isGone(id, what)) unread.current.delete(id);
      setCount(unread.current.size);
    };
    window.addEventListener(GONE_EVENT, drop);
    return () => window.removeEventListener(GONE_EVENT, drop);
  }, [sync]);

  // The list page marks things read in this tab.
  useEffect(() => {
    const read = (e: Event) => readUpTo((e as CustomEvent<number>).detail);
    window.addEventListener(READ_EVENT, read);
    return () => window.removeEventListener(READ_EVENT, read);
  }, [readUpTo]);

  // Leaving the page, pressing outside or Escape closes the panel.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !panel.current?.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  function readAll() {
    const newest = items?.[0]?.id;
    if (!newest) return;
    readUpTo(newest);
    emit(READ_EVENT, newest);
    void markNotificationsRead(newest);
  }

  return (
    <div ref={panel} className="sm:relative">
      <Link href="/dashboard/notifications" className="btn btn-ghost btn-sm relative" aria-expanded={open} aria-label={count ? `Notifications, ${count} unread` : "Notifications"}
        onClick={(e) => {
          // A plain press opens the panel; a new-tab press still goes to the page.
          if (e.ctrlKey || e.metaKey || e.shiftKey || pathname === "/dashboard/notifications") return;
          e.preventDefault();
          if (!open) void sync();
          setOpen(!open);
        }}>
        <Bell className="size-4" />
        {count > 0 && <span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-marker px-1 text-[0.625rem] leading-4 font-bold text-ink">{count > 9 ? "9+" : count}</span>}
      </Link>
      {open && (
        <div role="dialog" aria-label="Notifications" className="fixed inset-x-2 top-16 z-50 overflow-hidden rounded-3xl border border-line bg-surface text-ink shadow-xl sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-96">
          <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3.5">
            <h2 className="text-lg font-semibold">Notifications</h2>
            <button type="button" className="link text-sm" onClick={readAll} disabled={!count}>Mark all as read</button>
          </div>
          <ul className="max-h-[min(28rem,65vh)] divide-y divide-line overflow-y-auto overscroll-contain [scrollbar-color:var(--color-honey)_transparent] [scrollbar-width:thin]">
            {items?.slice(0, 15).map((i) => (
              <li key={i.id}>
                <NoticeRow notice={i} onOpen={() => { setOpen(false); if (!i.read) { readOne(i.id); void markNotificationRead(i.id); } }} />
              </li>
            ))}
            {items?.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted">Nothing yet.</li>}
            {!items && <li className="px-4 py-8 text-center text-sm text-muted">Loading…</li>}
          </ul>
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-sm font-semibold">
            <Link href="/dashboard/notifications" onClick={() => setOpen(false)} className="hover:underline">See all</Link>
            <DeleteAll newest={items?.[0]?.id} className="hover:underline" />
          </div>
        </div>
      )}
    </div>
  );
}
