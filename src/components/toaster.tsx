"use client";

import { CheckCircle2, CircleAlert, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

const NOTICES: Record<string, string> = {
  welcome: "Welcome to NotesforNotes. Your account is ready.",
  "email-verified": "Email confirmed. Thank you.",
  "email-sent": "Address changed. A new email is on its way.",
  "signed-in": "Signed in.",
  "signed-out": "You have signed out.",
  "password-reset": "Password updated. Sign in with your new password.",
  published: "Your resource is published.",
  submitted: "Submitted. It will appear once a moderator approves it.",
  resubmitted: "Changes saved and sent back for review.",
  saved: "Changes saved.",
  deleted: "Resource deleted.",
};

type Toast = { id: number; message: string; tone: "success" | "error" };

export function toast(message: string, tone: Toast["tone"] = "success") {
  window.dispatchEvent(new CustomEvent("unote:toast", { detail: { message, tone } }));
}

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const push = useCallback((message: string, tone: Toast["tone"]) => {
    const id = Date.now() + Math.random();
    setItems((list) => [...list.slice(-2), { id, message, tone }]);
    setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), tone === "error" ? 5000 : 3000);
  }, []);

  useEffect(() => {
    const listen = (e: Event) => {
      const { message, tone } = (e as CustomEvent).detail;
      push(message, tone);
    };
    window.addEventListener("unote:toast", listen);
    return () => window.removeEventListener("unote:toast", listen);
  }, [push]);

  useEffect(() => {
    const notice = params.get("notice");
    if (!notice) return;
    if (notice === "forbidden") push("You do not have access to that page.", "error");
    else if (NOTICES[notice]) push(NOTICES[notice], "success");
    const rest = new URLSearchParams(params);
    rest.delete("notice");
    router.replace(rest.size ? `${pathname}?${rest}` : pathname, { scroll: false });
  }, [params, pathname, router, push]);

  return (
    // Only the dismiss button takes clicks, so a message never blocks the page behind it.
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2 sm:left-auto sm:items-end" aria-live="polite" role="status">
      {items.map((t) => (
        <div key={t.id} className="rise flex w-fit max-w-sm items-start gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-white shadow-lg">
          {t.tone === "success"
            ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-marker" aria-hidden />
            : <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-300" aria-hidden />}
          <span className="min-w-0 flex-1">{t.message}</span>
          <button onClick={() => setItems((l) => l.filter((x) => x.id !== t.id))} aria-label="Dismiss" className="pointer-events-auto -m-1 p-1 text-white/60 hover:text-white">
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
