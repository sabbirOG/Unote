"use client";

import { Bookmark, Heart, Share2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { toggleReaction } from "@/server/actions/community";
import { cn } from "@/lib/utils";
import { toast } from "./toaster";

function Toggle({ kind, noteId, active, count, signedIn, slug }: {
  kind: "like" | "bookmark"; noteId: string; active: boolean; count?: number; signedIn: boolean; slug: string;
}) {
  const [state, setState] = useOptimistic({ active, count: count ?? 0 });
  const [pending, start] = useTransition();
  const router = useRouter();
  const Icon = kind === "like" ? Heart : Bookmark;
  return (
    <button
      className={cn("btn btn-secondary", state.active && "border-brand/40 bg-brand-soft text-brand")}
      aria-pressed={state.active}
      disabled={pending}
      onClick={() => {
        if (!signedIn) return router.push(`/login?next=/notes/${slug}`);
        start(async () => {
          const on = !state.active;
          setState({ active: on, count: state.count + (on ? 1 : -1) });
          const res = await toggleReaction(kind, noteId, on);
          if (res.error) toast(res.error, "error");
          else if (kind === "bookmark") toast(on ? "Saved to your library." : "Removed from saved.");
        });
      }}
    >
      <Icon className={cn("size-4", state.active && "fill-current")} />
      {kind === "like" ? <>Appreciate <span className="tabular-nums">{state.count}</span></> : state.active ? "Saved" : "Save"}
    </button>
  );
}

export function Reactions(props: { noteId: string; slug: string; liked: boolean; saved: boolean; likeCount: number; signedIn: boolean }) {
  const { noteId, slug, signedIn } = props;
  return (
    <div className="flex flex-wrap gap-2">
      <Toggle kind="like" noteId={noteId} slug={slug} signedIn={signedIn} active={props.liked} count={props.likeCount} />
      <Toggle kind="bookmark" noteId={noteId} slug={slug} signedIn={signedIn} active={props.saved} />
      <ShareButton />
    </div>
  );
}

export function ShareButton({ label = "Share" }: { label?: string }) {
  return (
    <button className="btn btn-secondary" onClick={async () => {
      const url = window.location.href.split("?")[0];
      try {
        if (navigator.share && window.matchMedia("(pointer: coarse)").matches) await navigator.share({ url });
        else {
          await navigator.clipboard.writeText(url);
          toast("Link copied.");
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") toast("Could not copy the link.", "error");
      }
    }}>
      <Share2 className="size-4" />{label}
    </button>
  );
}
