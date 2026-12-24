import { ArrowBigUp, Bell, Check, MessageCircle, Reply, X } from "lucide-react";
import Link from "next/link";
import type { Notice } from "@/lib/notifications";
import { cn, timeAgo } from "@/lib/utils";

const KINDS = {
  comment: [MessageCircle, "bg-brand text-white"],
  reply: [Reply, "bg-brand text-white"],
  upvote: [ArrowBigUp, "bg-marker text-ink"],
  approved: [Check, "bg-success text-white"],
  rejected: [X, "bg-danger text-white"],
  info: [Bell, "bg-ink text-white"],
} as const;

/** One notification: who, what happened, how long ago, and a dot while unread. */
export function NoticeRow({ notice, onOpen }: { notice: Notice; onOpen?: () => void }) {
  const [Icon, colour] = KINDS[notice.kind as keyof typeof KINDS] ?? KINDS.info;
  return (
    <Link href={notice.link} onClick={onOpen} className={cn("flex items-center gap-3 px-4 py-3 text-sm hover:bg-sunken", !notice.read && "bg-brand-soft")}>
      <span className="relative shrink-0">
        <span className="grid size-11 place-items-center rounded-full bg-honey text-base font-bold" aria-hidden>
          {notice.actor ? notice.actor.trim()[0]?.toUpperCase() : <Bell className="size-5" />}
        </span>
        <span className={cn("absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full border-2 border-surface", colour)} aria-hidden><Icon className="size-3" /></span>
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block break-words", !notice.read && "font-semibold")}>{notice.message}</span>
        <time dateTime={notice.createdAt} className="text-xs text-muted" suppressHydrationWarning>{timeAgo(notice.createdAt)}</time>
      </span>
      {!notice.read && <span className="size-2.5 shrink-0 rounded-full bg-brand"><span className="sr-only">Unread</span></span>}
    </Link>
  );
}
