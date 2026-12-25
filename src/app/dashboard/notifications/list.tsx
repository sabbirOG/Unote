"use client";

import { Bell, FileText, Inbox, Megaphone, MessageCircle, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { DeleteAll, NoticeRow } from "@/components/notice-row";
import { EmptyState } from "@/components/ui";
import { GONE_EVENT, isGone, NOTICE_EVENT, READ_EVENT, SYNC_EVENT, type Gone, type Notice } from "@/lib/notifications";
import { cn } from "@/lib/utils";
import { markNotificationsRead } from "@/server/actions/notifications";

/** Adds new arrivals; ones already shown keep their highlight while they are being read. */
const merge = (list: Notice[], more: Notice[]) => {
  const known = new Set(list.map((i) => i.id));
  const fresh = more.filter((i) => !known.has(i.id));
  return fresh.length ? [...fresh, ...list].sort((a, b) => b.id - a.id).slice(0, 50) : list;
};

const FILTERS = {
  Comments: ["comment", "reply"],
  People: ["upvote", "follow", "mention"],
  Notes: ["upload", "approved", "rejected"],
  News: ["announcement", "warning", "info"],
};
type Filter = keyof typeof FILTERS;
const ALL_OF: Record<Filter, string> = { Comments: "all comments", People: "all about people", Notes: "all about notes", News: "all news" };
const TABS = [[null, Inbox], ["Comments", MessageCircle], ["People", Users], ["Notes", FileText], ["News", Megaphone]] as const;

/** Counted in hours rather than calendar days, so server and browser agree whatever the time zone. */
function age(iso: string) {
  const hours = (Date.now() - new Date(iso).getTime()) / 3_600_000;
  return hours < 24 ? "Last 24 hours" : hours < 168 ? "Last 7 days" : "Earlier";
}

export function NotificationList({ initial }: { initial: Notice[] }) {
  const [items, setItems] = useState(initial);
  const [filter, setFilter] = useState<Filter | null>(null);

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
    return <div className="max-w-3xl"><EmptyState icon={<Bell className="size-5" />} title="Nothing yet">You will hear here when someone comments on, replies to or upvotes your work, or an upload is reviewed.</EmptyState></div>;
  }
  const shown = items.filter((i) => !filter || FILTERS[filter].includes(i.kind));
  const groups = Object.entries(Object.groupBy(shown, (i) => age(i.createdAt)));
  return (
    <div className="card max-w-3xl overflow-hidden">
      {/* Five equal parts that always fit: icon over word on phones, side by side where there is room. */}
      <div role="group" aria-label="Show" className="flex border-b border-line sm:px-2">
        {TABS.map(([f, Icon]) => {
          const on = filter === f;
          const count = f ? items.filter((i) => FILTERS[f].includes(i.kind)).length : 0;
          return (
            <button key={f ?? "All"} type="button" aria-pressed={on} onClick={() => setFilter(f)}
              className={cn("relative flex flex-auto flex-col items-center justify-center gap-1 px-1 pt-3 pb-2.5 text-xs font-semibold transition-colors -outline-offset-4 after:absolute after:inset-x-2 after:-bottom-px after:h-[3px] after:rounded-t-full after:transition-colors sm:flex-1 sm:flex-row sm:gap-2 sm:py-4 sm:text-sm", on ? "text-ink after:bg-marker" : "text-muted hover:text-ink hover:after:bg-line")}>
              <Icon className="size-5 shrink-0 sm:size-4" aria-hidden />
              {f ?? "All"}
              {count > 0 && <span className={cn("absolute top-1.5 left-1/2 ml-1 min-w-4 rounded-full px-1 text-center text-[0.625rem] leading-4 font-bold text-ink tabular-nums sm:static sm:ml-0 sm:min-w-5 sm:px-1.5 sm:text-xs sm:leading-5", on ? "bg-marker" : "bg-sunken")}>{count}</span>}
            </button>
          );
        })}
      </div>
      {groups.map(([label, list]) => (
        <section key={label} aria-label={label}>
          <h2 className="border-b border-line bg-paper/50 px-5 py-2 font-sans text-xs font-semibold tracking-wide text-muted">{label}</h2>
          <ul className="divide-y divide-line border-b border-line last:border-b-0">
            {list!.map((i) => <li key={i.id}><NoticeRow notice={i} /></li>)}
          </ul>
        </section>
      ))}
      {!shown.length && <p className="px-5 py-14 text-center text-sm text-muted">Nothing here yet.</p>}
      <div className="flex items-center justify-between gap-3 bg-paper/50 py-2 pr-3 pl-5 text-xs text-muted">
        <p>Notifications are kept for 90 days.</p>
        <DeleteAll key={filter} newest={shown[0]?.id} kinds={filter ? FILTERS[filter] : undefined} what={filter ? ALL_OF[filter] : undefined} className="shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold text-muted hover:bg-danger-soft hover:text-danger" />
      </div>
    </div>
  );
}
