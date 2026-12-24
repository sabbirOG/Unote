"use client";

import { Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { DeleteAll, NoticeRow } from "@/components/notice-row";
import { EmptyState } from "@/components/ui";
import { GONE_EVENT, isGone, NOTICE_EVENT, READ_EVENT, SYNC_EVENT, type Gone, type Notice } from "@/lib/notifications";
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
    const drop = (e: Event) => setItems((list) => list.filter((i) => !isGone(i.id, (e as CustomEvent<Gone>).detail)));
    window.addEventListener(SYNC_EVENT, many);
    window.addEventListener(GONE_EVENT, drop);
    return () => {
      window.removeEventListener(NOTICE_EVENT, one);
      window.removeEventListener(SYNC_EVENT, many);
      window.removeEventListener(GONE_EVENT, drop);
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
    return <EmptyState icon={<Bell className="size-5" />} title="Nothing yet">You will hear here when someone comments on, replies to or upvotes your work, or an upload is reviewed.</EmptyState>;
  }
  return (
    <>
      <div className="mb-3 flex justify-end text-sm font-semibold"><DeleteAll newest={items[0].id} className="btn btn-secondary btn-sm" /></div>
      <ul className="card divide-y divide-line overflow-hidden">
        {items.map((i) => (
          <li key={i.id}><NoticeRow notice={i} /></li>
        ))}
      </ul>
    </>
  );
}
