"use client";

import { ArrowBigUp, AtSign, Bell, Check, FileText, Megaphone, MessageCircle, Reply, Trash2, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type PointerEvent } from "react";
import { GONE_EVENT, type Gone, type Notice } from "@/lib/notifications";
import { cn, timeAgo } from "@/lib/utils";
import { deleteAllNotifications, deleteNotification } from "@/server/actions/notifications";
import { toast } from "./toaster";

const KINDS = {
  comment: [MessageCircle, "bg-brand text-white"],
  reply: [Reply, "bg-brand text-white"],
  follow: [UserPlus, "bg-brand text-white"],
  upload: [FileText, "bg-brand text-white"],
  mention: [AtSign, "bg-brand text-white"],
  upvote: [ArrowBigUp, "bg-marker text-ink"],
  approved: [Check, "bg-success text-white"],
  rejected: [X, "bg-danger text-white"],
  announcement: [Megaphone, "bg-ink text-white"],
  info: [Bell, "bg-ink text-white"],
} as const;
const FAR = 90;

const gone = (what: Gone) => window.dispatchEvent(new CustomEvent(GONE_EVENT, { detail: what }));

/** One notification: who, what happened, how long ago, and a dot while unread. Swipe sideways to delete. */
export function NoticeRow({ notice, onOpen }: { notice: Notice; onOpen?: () => void }) {
  const [Icon, colour] = KINDS[notice.kind as keyof typeof KINDS] ?? KINDS.info;
  const [shift, setShift] = useState(0);
  const from = useRef<{ x: number; y: number; id: number } | null>(null);
  const swiped = useRef(false);

  async function remove() {
    gone({ id: notice.id });
    if (!(await deleteNotification(notice.id).catch(() => false))) toast("Could not delete that. Reload and try again.", "error");
  }
  function move(e: PointerEvent) {
    const start = from.current;
    if (!start || start.id !== e.pointerId) return;
    const x = e.clientX - start.x;
    if (!swiped.current) {
      if (Math.abs(x) < 10 || Math.abs(x) < Math.abs(e.clientY - start.y)) return;
      swiped.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setShift(x);
  }
  function end(cancelled: boolean) {
    from.current = null;
    if (!cancelled && Math.abs(shift) > FAR) return void remove();
    setShift(0);
  }

  return (
    <div className={cn("relative overflow-hidden", shift !== 0 && "bg-danger")}>
      {shift !== 0 && <Trash2 className={cn("absolute top-1/2 size-5 -translate-y-1/2 text-white", shift < 0 ? "right-5" : "left-5")} aria-hidden />}
      <div
        onPointerDown={(e) => { swiped.current = false; if (e.button === 0) from.current = { x: e.clientX, y: e.clientY, id: e.pointerId }; }}
        onPointerMove={move} onPointerUp={() => end(false)} onPointerCancel={() => end(true)}
        // Links can be dragged by default, which would end the swipe.
        onDragStart={(e) => e.preventDefault()}
        onClickCapture={(e) => { if (swiped.current) { e.preventDefault(); e.stopPropagation(); } }}
        style={{ transform: shift ? `translateX(${shift}px)` : undefined }}
        className={cn("relative flex touch-pan-y items-center select-none", !from.current && "transition-transform", notice.read ? "bg-surface" : "bg-brand-soft")}
      >
        <Link href={notice.link} onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-sm hover:underline">
          <span className="relative shrink-0">
            <span className="grid size-11 place-items-center rounded-full bg-honey text-base font-bold" aria-hidden>
              {notice.actor ? notice.actor.trim()[0]?.toUpperCase() : <Bell className="size-5" />}
            </span>
            <span className={cn("absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full border-2 border-surface", colour)} aria-hidden><Icon className="size-3" /></span>
          </span>
          <span className="min-w-0 flex-1">
            <span className={cn("block break-words whitespace-pre-line", !notice.read && "font-semibold")}>{notice.message}</span>
            <time dateTime={notice.createdAt} className="text-xs text-muted" suppressHydrationWarning>{timeAgo(notice.createdAt)}</time>
          </span>
          {!notice.read && <span className="size-2.5 shrink-0 rounded-full bg-brand"><span className="sr-only">Unread</span></span>}
        </Link>
        <button type="button" onClick={() => void remove()} aria-label="Delete notification" title="Delete" className="m-2 grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-honey hover:text-ink"><X className="size-4" /></button>
      </div>
    </div>
  );
}

/** Asks once more in place before clearing the list. Anything newer than what is shown stays. */
export function DeleteAll({ newest, className }: { newest: number | undefined; className?: string }) {
  const [sure, setSure] = useState(false);
  if (!newest) return null;
  return (
    <button type="button" className={cn(className, sure && "text-danger")} onBlur={() => setSure(false)} onClick={async () => {
      if (!sure) return setSure(true);
      setSure(false);
      gone({ upTo: newest });
      if (!(await deleteAllNotifications(newest).catch(() => false))) toast("Could not delete them. Reload and try again.", "error");
    }}>{sure ? "Press again to delete all" : "Delete all"}</button>
  );
}
