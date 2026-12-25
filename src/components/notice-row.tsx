"use client";

import { ArrowBigUp, AtSign, Bell, Check, FileText, Megaphone, MessageCircle, Reply, Trash2, TriangleAlert, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import { GONE_EVENT, type Gone, type Notice } from "@/lib/notifications";
import { cn, timeAgo } from "@/lib/utils";
import { deleteAllNotifications, deleteNotification } from "@/server/actions/notifications";
import { toast } from "./toaster";
import { Avatar } from "./ui";

// Icon, its colours, and the word shown beside the time.
const KINDS = {
  comment: [MessageCircle, "bg-brand text-white", "Comment"],
  reply: [Reply, "bg-brand text-white", "Reply"],
  mention: [AtSign, "bg-brand text-white", "Reference"],
  follow: [UserPlus, "bg-ink text-white", "Follower"],
  upvote: [ArrowBigUp, "bg-marker text-ink", "Upvote"],
  upload: [FileText, "bg-ink text-white", "New note"],
  approved: [Check, "bg-success text-white", "Approved"],
  rejected: [X, "bg-danger text-white", "Not approved"],
  warning: [TriangleAlert, "bg-danger text-white", "Warning"],
  announcement: [Megaphone, "bg-ink text-white", "Announcement"],
  info: [Bell, "bg-ink text-white", "NotesforNotes"],
} as const;
const UNREAD = "bg-[color-mix(in_srgb,var(--color-brand-soft)_32%,var(--color-surface))]";

/** The message with the person and the “title” standing out, so a list can be scanned. */
function Message({ text, actor }: { text: string; actor: string }) {
  const named = actor && text.startsWith(actor);
  const rest = named ? text.slice(actor.length) : text;
  return <>{named && <strong className="font-semibold text-ink">{actor}</strong>}{rest.split(/(“[^”]*”)/).map((part, i) => (i % 2 ? <span key={i} className="font-medium text-ink">{part}</span> : part))}</>;
}
const FAR = 90;

const never = () => () => {};
/** How long ago, and exactly when by the reader's own clock. The server does not know their time zone, so that part is added in the browser. */
function When({ iso }: { iso: string }) {
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  const at = new Date(iso);
  const exact = inBrowser && new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(at);
  const recent = Date.now() - at.getTime() < 7 * 86_400_000;
  return <time dateTime={iso} suppressHydrationWarning>{(!exact || recent) && timeAgo(iso)}{exact && recent && " · "}{exact && <span className="whitespace-nowrap">{exact}</span>}</time>;
}

const gone = (what: Gone) => window.dispatchEvent(new CustomEvent(GONE_EVENT, { detail: what }));

/** One notification: who, what happened, how long ago, and a dot while unread. Swipe sideways to delete. */
export function NoticeRow({ notice, onOpen }: { notice: Notice; onOpen?: () => void }) {
  const [Icon, colour, word] = KINDS[notice.kind as keyof typeof KINDS] ?? KINDS.info;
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
        // A press of Enter counts as a click without a pointer, so an earlier swipe must not stop it.
        onClickCapture={(e) => { if (swiped.current && e.detail) { e.preventDefault(); e.stopPropagation(); } }}
        style={{ transform: shift ? `translateX(${shift}px)` : undefined }}
        className={cn("group/row relative flex touch-pan-y items-center select-none", !from.current && "transition-transform", notice.read ? "bg-surface hover:bg-paper/60" : UNREAD)}
      >
        {!notice.read && <span className="absolute inset-y-0 left-0 w-1 bg-marker"><span className="sr-only">Unread</span></span>}
        <Link href={notice.link} onClick={onOpen} className="flex min-w-0 flex-1 items-start gap-3.5 py-4 pl-5 text-sm">
          {notice.actor ? (
            <span className="relative shrink-0" aria-hidden>
              <Avatar name={notice.actor} className="size-11 text-sm" />
              <span className={cn("absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full ring-2 ring-surface", colour)}><Icon className="size-3" /></span>
            </span>
          ) : <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", colour)} aria-hidden><Icon className="size-5" /></span>}
          <span className="min-w-0 flex-1 self-center">
            <span className={cn("block leading-relaxed break-words whitespace-pre-line", notice.read ? "text-muted" : "text-ink")}><Message text={notice.message} actor={notice.actor} /></span>
            <span className="mt-0.5 block text-xs text-muted">{word} · <When iso={notice.createdAt} /></span>
          </span>
        </Link>
        <button type="button" onClick={() => void remove()} aria-label="Delete notification" title="Delete"
          className="m-2 mr-3 grid size-8 shrink-0 place-items-center rounded-full text-muted transition-opacity group-hover/row:opacity-100 hover:bg-sunken hover:text-ink focus-visible:opacity-100 pointer-fine:opacity-0"><X className="size-4" /></button>
      </div>
    </div>
  );
}

/** Asks once more in place before clearing the list, or only the `kinds` a filter shows. Anything newer than what is shown stays. */
export function DeleteAll({ newest, className, kinds, what = "all" }: { newest: number | undefined; className?: string; kinds?: string[]; what?: string }) {
  const [sure, setSure] = useState(false);
  if (!newest) return null;
  return (
    <button type="button" className={cn(className, sure && "text-danger")} onBlur={() => setSure(false)} onClick={async () => {
      if (!sure) return setSure(true);
      setSure(false);
      if (!kinds) gone({ upTo: newest });
      const went = await deleteAllNotifications(newest, kinds).catch(() => false as const);
      if (!went) toast("Could not delete them. Reload and try again.", "error");
      else if (kinds) gone(went);
    }}>{sure ? `Press again to delete ${what}` : `Delete ${what}`}</button>
  );
}
