"use client";

import { Bookmark, Share2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { toggleBookmark } from "@/server/actions/community";
import { cn } from "@/lib/utils";
import { toast } from "./toaster";
import { Votes, type Tally } from "./votes";

function SaveToggle({ noteId, active, signedIn, slug }: { noteId: string; active: boolean; signedIn: boolean; slug: string }) {
  const [saved, setSaved] = useOptimistic(active);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      className={cn("btn btn-secondary", saved && "border-brand/40 bg-brand-soft text-brand")}
      aria-pressed={saved}
      disabled={pending}
      onClick={() => {
        if (!signedIn) return router.push(`/login?next=/notes/${slug}`);
        start(async () => {
          const on = !saved;
          setSaved(on);
          const res = await toggleBookmark(noteId, on);
          if (res.error) toast(res.error, "error");
          else toast(on ? "Saved to your library." : "Removed from saved.");
        });
      }}
    >
      <Bookmark className={cn("size-4", saved && "fill-current")} />
      {saved ? "Saved" : "Save"}
    </button>
  );
}

export function Reactions({ noteId, slug, saved, votes, signedIn }: { noteId: string; slug: string; saved: boolean; votes: Tally; signedIn: boolean }) {
  return (
    // No box of its own, so these wrap together with the buttons around them.
    <div className="contents">
      <Votes target="note" id={noteId} tally={votes} large />
      <SaveToggle noteId={noteId} slug={slug} signedIn={signedIn} active={saved} />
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
