"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/ui";
import { NOTICE_EVENT, READ_EVENT, SYNC_EVENT, type Notice } from "@/lib/notifications";
import { cn, formatDate } from "@/lib/utils";
import { markNotificationsRead } from "@/server/actions/notifications";

/** Adds new arrivals; ones already shown keep their highlight while they are being read. */
const merge = (list: Notice[], more: Notice[]) => {
  const known = new Set(list.map((i) => i.id));
  const fresh = more.filter((i) => !known.has(i.id));
  return fresh.length ? [...fresh, ...list].sort((a, b) => b.id - a.id).slice(0, 50) : list;
};

export function NotificationList({ initial }: { initial: Notice[] }) {
  const [items, setItems] = useState(initial);

  useEffect(() => {
    const one = (e: Event) => setItems((list) => merge(list, [(e as CustomEvent<Notice>).detail]));
    const many = (e: Event) => setItems((list) => merge(list, (e as CustomEvent<Notice[]>).detail));
    window.addEventListener(NOTICE_EVENT, one);
    window.addEventListener(SYNC_EVENT, many);
    return () => {
      window.removeEventListener(NOTICE_EVENT, one);
      window.removeEventListener(SYNC_EVENT, many);
    };
  }, []);

  // Anything on screen counts as seen, but not while the tab is in the background.
  useEffect(() => {
    const newest = items.find((i) => !i.read)?.id;
    if (!newest) return;
    const see = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", see);
      void markNotificationsRead(newest).then(() => window.dispatchEvent(new CustomEvent(READ_EVENT, { detail: newest })));
    };
    document.addEventListener("visibilitychange", see);
    see();
    return () => document.removeEventListener("visibilitychange", see);
  }, [items]);

  if (!items.length) {
    return <EmptyState icon={<Bell className="size-5" />} title="Nothing yet">You will hear here when an upload is reviewed or someone comments on it.</EmptyState>;
  }
  return (
    <ul className="card divide-y divide-line overflow-hidden">
      {items.map((i) => (
        <li key={i.id} className={cn(!i.read && "bg-brand-soft")}>
          <Link href={i.link} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm hover:bg-sunken">
            <span className={cn("min-w-0 break-words", !i.read && "font-semibold")}>{i.message}</span>
            <span className="text-muted">{formatDate(i.createdAt)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
