"use client";

import { BellRing, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { dropPush, pushKey, savePush } from "@/server/actions/push";
import { toast } from "./toaster";

/** Remembers on this device who turned it on, so it follows them through a new login and never moves to someone else. */
const MINE = "push";
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const current = async () => (await navigator.serviceWorker.getRegistration("/sw.js"))?.pushManager.getSubscription();
const mark = (userId: string | null) => {
  try {
    if (userId) localStorage.setItem(MINE, userId);
    else localStorage.removeItem(MINE);
  } catch { /* Private windows may refuse; it then has to be turned on again after a login. */ }
};

/** After logging in again, picks up where this device was. Shows nothing. */
export function PushSync({ userId }: { userId: string }) {
  useEffect(() => {
    if (!supported() || Notification.permission !== "granted") return;
    try {
      if (localStorage.getItem(MINE) !== userId) return;
    } catch { return; }
    void current().then((sub) => sub && savePush(sub.toJSON())).catch(() => {});
  }, [userId]);
  return null;
}

type State = "off" | "on" | "blocked" | "install" | "none";

/** Turns on notifications that arrive with the site closed, for this device. */
export function PushToggle({ userId }: { userId: string }) {
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supported()) {
      // iPhones offer it only to sites on the home screen.
      const apple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      return setState(apple ? "install" : "none");
    }
    if (Notification.permission === "denied") return setState("blocked");
    let mine = false;
    try { mine = localStorage.getItem(MINE) === userId; } catch { /* as if off */ }
    current().then((sub) => setState(sub && mine ? "on" : "off"), () => setState("off"));
  }, [userId]);

  async function turnOn() {
    setBusy(true);
    try {
      // Asked first: browsers want the question to follow the press directly.
      const answer = await Notification.requestPermission();
      if (answer !== "granted") return setState(answer === "denied" ? "blocked" : "off");
      const key = await pushKey();
      if (!key) throw new Error("Signed out");
      await navigator.serviceWorker.register("/sw.js");
      const registration = await navigator.serviceWorker.ready;
      const sub = (await registration.pushManager.getSubscription()) ?? (await Promise.race([
        registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }),
        // Some browsers never answer when they cannot reach their own service.
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("No answer")), 30_000)),
      ]));
      if (!(await savePush(sub.toJSON()))) throw new Error("Not saved");
      mark(userId);
      setState("on");
      toast("Notifications are on for this device.");
    } catch {
      toast("Could not turn on notifications here. Try again, or use another browser.", "error");
    } finally {
      setBusy(false);
    }
  }
  async function turnOff() {
    setBusy(true);
    try {
      const sub = await current();
      if (sub) {
        await dropPush(sub.endpoint);
        await sub.unsubscribe();
      }
      mark(null);
      setState("off");
    } catch {
      toast("Could not turn them off. Try again.", "error");
    } finally {
      setBusy(false);
    }
  }

  if (!state || state === "none") return null;
  const text = {
    off: "Get these on this device, even when the site is closed.",
    on: "This device gets them even when the site is closed.",
    blocked: "Notifications are blocked. Allow them for this site in your browser settings.",
    install: "On iPhone and iPad: tap Share, then Add to Home Screen. Open the site from there to turn on notifications.",
  }[state];
  return (
    <div className="card mt-6 -mb-2 flex max-w-3xl flex-wrap items-center gap-3 px-5 py-3.5 text-sm">
      <BellRing className="size-5 shrink-0 text-brand" aria-hidden />
      <p className="min-w-0 flex-1 basis-52">{text}</p>
      {(state === "off" || state === "on") && (
        <button type="button" className={state === "off" ? "btn btn-dark btn-sm" : "btn btn-secondary btn-sm"} disabled={busy} onClick={() => void (state === "off" ? turnOn() : turnOff())}>
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}{state === "off" ? "Turn on" : "Turn off"}
        </button>
      )}
    </div>
  );
}
