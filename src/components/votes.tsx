"use client";

import { ArrowBigDown, ArrowBigUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { cn } from "@/lib/utils";
import { vote } from "@/server/actions/community";
import { toast } from "./toaster";

export type Tally = { up: number; down: number; mine: number };

/** Up and down arrows for a note or a comment. Pressing the chosen one again takes the vote back. */
export function Votes({ target, id, tally, signedIn, slug, large }: {
  target: "note" | "comment"; id: string | number; tally: Tally; signedIn: boolean; slug: string; large?: boolean;
}) {
  const [state, setState] = useOptimistic(tally);
  const [pending, start] = useTransition();
  const router = useRouter();

  function press(value: 1 | -1) {
    if (!signedIn) return router.push(`/login?next=/notes/${slug}`);
    const mine = state.mine === value ? 0 : value;
    start(async () => {
      setState({ mine, up: state.up - Number(state.mine === 1) + Number(mine === 1), down: state.down - Number(state.mine === -1) + Number(mine === -1) });
      const res = await vote(target, String(id), mine);
      if (res.error) toast(res.error, "error");
    });
  }

  const thing = target === "note" ? "resource" : "comment";
  return (
    <span className="inline-flex items-center gap-1" role="group" aria-label={`Votes on this ${thing}`}>
      {([[1, "Upvote", ArrowBigUp, state.up], [-1, "Downvote", ArrowBigDown, state.down]] as const).map(([value, label, Icon, count]) => (
        <button key={value} type="button" disabled={pending} onClick={() => press(value)} aria-pressed={state.mine === value} aria-label={`${label}, ${count}`} title={label}
          className={cn(large ? "btn btn-secondary" : "inline-flex items-center gap-1 rounded-full px-1.5 py-1 text-sm font-semibold text-muted hover:text-ink",
            state.mine === value && (large ? "border-brand/40 bg-brand-soft text-brand" : "text-brand"))}>
          <Icon className={cn(large ? "size-4" : "size-4", state.mine === value && "fill-current")} aria-hidden />
          <span className="tabular-nums">{count}</span>
        </button>
      ))}
    </span>
  );
}
