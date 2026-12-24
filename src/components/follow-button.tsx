"use client";

import { UserCheck, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { cn } from "@/lib/utils";
import { setFollow } from "@/server/actions/follow";
import { toast } from "./toaster";

export function FollowButton({ username, name, following, signedIn, small }: { username: string; name: string; following: boolean; signedIn: boolean; small?: boolean }) {
  const [on, setOn] = useOptimistic(following);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button type="button" className={cn("btn", on ? "btn-secondary" : "btn-dark", small && "btn-sm")} aria-pressed={on} aria-label={on ? `Following ${name}` : `Follow ${name}`} title={on ? "Press to unfollow" : undefined} disabled={pending}
      onClick={() => {
        if (!signedIn) return router.push(`/login?next=/u/${username}`);
        start(async () => {
          setOn(!on);
          const result = await setFollow(username, !on);
          if ("error" in result) return toast(result.error, "error");
          router.refresh();
        });
      }}>
      {on ? <UserCheck className="size-4" aria-hidden /> : <UserPlus className="size-4" aria-hidden />}{on ? "Following" : "Follow"}
    </button>
  );
}
