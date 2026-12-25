"use client";

import { Check, CircleAlert, Download, Globe, KeyRound, Loader2, Lock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { QrButton } from "@/components/qr-button";
import { ShareButton } from "@/components/reactions";
import { ActionForm, Field, Submit } from "@/components/form";
import { UNOTE_MAX_CHARS, type FormState } from "@/lib/constants";
import { mergeText, moveCaret } from "@/lib/merge";
import { isPrivate, KEY_LENGTH, KEY_LETTERS, pageName, PIN_FIELD, privateSlug, type SaveResult, type Share } from "@/lib/unote";
import { toast } from "@/components/toaster";
import { forgetPage, rememberPage } from "../recent";
import { Dialog } from "@/components/dialog";
import { cn } from "@/lib/utils";
import { changePin, claimMyPage, revokeShare, shortenShare } from "@/server/actions/unote";

type Status = "saved" | "saving" | "conflict" | "error" | "paused";

/** The shortest gap between two saves, so typing streams out without a request for every key. */
const SEND_MS = 120;
/** After this long without any change, check now and then instead of keeping a request open. */
const IDLE_MS = 2 * 60_000;
/** A page left open and untouched stops checking, so it does not use up the site's free hosting. */
const PAUSE_MS = 10 * 60_000;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const count = (n: number) => `${n.toLocaleString("en")} / ${UNOTE_MAX_CHARS.toLocaleString("en")} characters · anyone who can open this page can edit it`;
const TEXT = "field h-[60vh] min-h-60 p-5 leading-7 [scrollbar-gutter:stable] whitespace-pre-wrap break-words";

export function ShareEditor({ slug, initial, owner, pinKey, claimable }: { slug: string; initial: Share; owner: boolean; pinKey: string | null; claimable: boolean }) {
  const router = useRouter();
  const hidden = isPrivate(slug);
  const pinned = pinKey !== null;
  const [revoked, setRevoked] = useState(Boolean(initial.revoked));
  const [revoking, setRevoking] = useState(false);
  /** Set once this page is closed to us, so nothing more is sent or fetched. */
  const gone = useRef(Boolean(initial.revoked));
  const [status, setStatus] = useState<Status>("saved");
  const [message, setMessage] = useState("");
  const [empty, setEmpty] = useState(!initial.content);
  /** Where the other writer's cursor is. */
  const [peer, setPeer] = useState<number | null>(null);

  // The text box keeps its own text. Re-rendering on every key is what made typing lag on phones.
  const area = useRef<HTMLTextAreaElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const counter = useRef<HTMLParagraphElement>(null);
  const [me] = useState(() => Math.random().toString(36).slice(2).padEnd(10, "0"));
  const latest = useRef(initial.content);
  const synced = useRef(initial.content);
  const revision = useRef(initial.revision);
  const saving = useRef(false);
  const composing = useRef(false);
  const theirs = useRef<Share | null>(null);
  const sentAt = useRef(0);
  const changedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const peerTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const noteText = useCallback((next: string) => {
    latest.current = next;
    if (counter.current) counter.current.textContent = count(next.length);
    setEmpty(!next);
  }, []);

  const show = useCallback((next: string) => {
    const el = area.current;
    if (el && el.value !== next) {
      const focused = document.activeElement === el;
      const [start, end, top] = [moveCaret(el.value, next, el.selectionStart), moveCaret(el.value, next, el.selectionEnd), el.scrollTop];
      el.value = next;
      if (focused) el.setSelectionRange(start, end);
      el.scrollTop = top;
    }
    noteText(next);
  }, [noteText]);

  // "Saved" only after a short pause, so the label does not blink between keys.
  const saved = useCallback(() => {
    clearTimeout(settle.current);
    settle.current = setTimeout(() => latest.current === synced.current && setStatus("saved"), 600);
  }, []);

  const showPeer = useCallback((position: number | null) => {
    clearTimeout(peerTimer.current);
    setPeer(position);
    if (position !== null) peerTimer.current = setTimeout(() => setPeer(null), 8000);
  }, []);

  const lock = useCallback(() => {
    gone.current = true;
    latest.current = synced.current = "";
    setRevoked(true);
    forgetPage(slug);
  }, [slug]);

  /** The PIN was changed, or the page was removed: load again, which asks for the PIN if there is one. */
  const reopen = useCallback(() => {
    gone.current = true;
    latest.current = synced.current = "";
    window.location.reload();
  }, []);

  /** Fold someone else's version into ours. */
  const receive = useCallback((remote: Share) => {
    changedAt.current = Date.now();
    if (gone.current) return;
    if (remote.revoked) return lock();
    // With the page gone its name is public again; nothing meant for the PIN page may be written there.
    if (remote.revision === 0 && pinned) return reopen();
    if (remote.revision === 0) {
      // Removed by a moderator: do not put it back from this tab.
      revision.current = 0;
      synced.current = "";
      show("");
      showPeer(null);
      setStatus("saved");
      return;
    }
    if (remote.revision <= revision.current) return;
    // Our own earlier save whose reply never arrived: nothing to merge.
    if (remote.writer?.id === me) {
      revision.current = remote.revision;
      synced.current = remote.content;
      return;
    }
    const merged = mergeText(synced.current, latest.current, remote.content);
    if (!merged.clean) {
      theirs.current = remote;
      setStatus("conflict");
      return;
    }
    revision.current = remote.revision;
    synced.current = remote.content;
    show(merged.text);
    if (remote.writer) showPeer(moveCaret(remote.content, merged.text, remote.writer.caret));
    if (merged.text === remote.content) saved();
  }, [me, show, showPeer, saved, lock, pinned, reopen]);

  const save = useCallback(async function run() {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (gone.current || saving.current || theirs.current || latest.current === synced.current) return;
    saving.current = true;
    sentAt.current = Date.now();
    const sending = latest.current;
    let failed = false;
    try {
      const response = await fetch(`/api/unote/${slug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: sending, base: revision.current, writer: { id: me, caret: area.current?.selectionStart ?? sending.length } }),
      });
      const result = (await response.json()) as SaveResult;
      if (result.status === "saved") {
        synced.current = sending;
        revision.current = result.revision;
        saved();
      } else if (result.status === "revoked") {
        if (!gone.current) lock();
      } else if (result.status === "locked") {
        if (!gone.current) reopen();
      } else if (result.status === "conflict") {
        // Changing the text under a half-typed character breaks input methods; the next save tries again.
        if (composing.current) await sleep(200);
        else receive(result);
      } else {
        failed = true;
        setMessage(result.message);
        setStatus("error");
      }
    } catch {
      failed = true;
      setMessage("Offline. Your text is still here.");
      setStatus("error");
    } finally {
      saving.current = false;
    }
    // Anything typed or merged while the request was in flight goes out next. Failures wait a moment.
    if (!theirs.current && latest.current !== synced.current) timer.current ??= setTimeout(run, failed ? 2000 : SEND_MS);
  }, [slug, me, receive, saved, lock, reopen]);

  function change(value: string) {
    changedAt.current = Date.now();
    // Keep their cursor on the same words when we type above it.
    if (peer !== null) setPeer(moveCaret(latest.current, value, peer));
    noteText(value);
    clearTimeout(settle.current);
    if (!theirs.current) setStatus("saving");
    // Not reset on each keystroke, so others see the text while you are still typing.
    timer.current ??= setTimeout(save, Math.max(0, SEND_MS - (Date.now() - sentAt.current)));
  }

  // Waits for other people's changes.
  useEffect(() => {
    let alive = true;
    let request: AbortController | null = null;
    async function listen() {
      // Lets the page finish loading before a request is left open.
      await sleep(900);
      while (alive && !gone.current) {
        if (document.hidden || saving.current || theirs.current || composing.current) { await sleep(150); continue; }
        if (latest.current !== synced.current) { void save(); await sleep(150); continue; }
        const quiet = Date.now() - changedAt.current;
        if (quiet > PAUSE_MS) { setStatus("paused"); await sleep(500); continue; }
        const idle = quiet > IDLE_MS;
        // Checked in short steps, so coming back to the page is noticed at once.
        for (let i = 0; idle && i < 20 && alive && Date.now() - changedAt.current > IDLE_MS; i++) await sleep(500);
        request = new AbortController();
        try {
          const response = await fetch(`/api/unote/${slug}?rev=${revision.current}${idle ? "&now" : ""}`, { signal: request.signal, cache: "no-store" });
          if (response.status === 200) {
            const remote = (await response.json()) as Share;
            // While our own save is on its way, its reply settles what the page holds.
            if (alive && !saving.current && !composing.current) receive(remote);
            if (latest.current !== synced.current) void save();
          } else if (response.status === 401) {
            if (alive && !gone.current) reopen();
          } else if (!response.ok) await sleep(3000);
        } catch {
          if (alive && !request.signal.aborted) await sleep(2000);
        }
      }
    }
    const wake = () => {
      if (Date.now() - changedAt.current <= IDLE_MS) return;
      changedAt.current = Date.now();
      setStatus((s) => (s === "paused" ? "saved" : s));
    };
    changedAt.current = Date.now();
    void listen();
    const visibility = () => {
      if (document.hidden) { request?.abort(); void save(); } else wake();
    };
    const warn = (e: BeforeUnloadEvent) => latest.current !== synced.current && e.preventDefault();
    const activity = ["pointerdown", "pointermove", "keydown", "focus"] as const;
    for (const name of activity) window.addEventListener(name, wake, { passive: true });
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("beforeunload", warn);
    return () => {
      alive = false;
      request?.abort();
      for (const name of activity) window.removeEventListener(name, wake);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("beforeunload", warn);
      void save();
    };
  }, [slug, save, receive, reopen]);

  useEffect(() => {
    // Scanned on a device that already had access: keep the key out of the address bar.
    if (location.hash.startsWith("#k=")) history.replaceState(null, "", location.pathname);
    if (!hidden && !pinned) return;
    if (initial.revoked) forgetPage(slug);
    else rememberPage(slug);
  }, [hidden, pinned, slug, initial.revoked]);

  async function revoke() {
    setRevoking(true);
    await save();
    gone.current = true;
    const result = await revokeShare(slug).catch(() => ({ error: "Could not revoke access. Check your connection." }));
    if ("error" in result) {
      gone.current = false;
      setRevoking(false);
      return toast(result.error, "error");
    }
    forgetPage(slug);
    toast("Old link closed. Share the new link with people who should still have access.");
    router.replace(`/unote/${result.slug}`);
  }

  async function shorten(_: FormState, form: FormData): Promise<FormState> {
    await save();
    gone.current = true;
    const result = await shortenShare(slug, String(form.get("name")), String(form.get("pin"))).catch(() => ({ error: "Could not change the link. Check your connection." }));
    if ("error" in result) {
      gone.current = false;
      return { error: result.error };
    }
    forgetPage(slug);
    router.replace(`/unote/${result.slug}`);
    return { ok: "Short link ready. The old long link is closed." };
  }

  async function newPin(_: FormState, form: FormData): Promise<FormState> {
    const result = await changePin(slug, String(form.get("pin"))).catch(() => ({ error: "Could not change the PIN. Check your connection." }));
    if ("error" in result) return { error: result.error };
    // Brings the key for the new QR code.
    router.refresh();
    return { ok: "PIN changed. Everyone else needs the new one." };
  }

  async function copyToPrivate() {
    const key = Array.from(crypto.getRandomValues(new Uint8Array(KEY_LENGTH)), (b) => KEY_LETTERS[b % 32]).join("");
    const target = privateSlug(slug, key);
    const response = await fetch(`/api/unote/${target}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: latest.current, base: 0, writer: { id: me, caret: 0 } }),
    }).catch(() => null);
    if (!response?.ok) return toast("Could not make a private copy. Try again.", "error");
    toast("This is your private copy. The public page still has the old text, so clear it if you need to.");
    router.push(`/unote/${target}`);
  }

  // The layer that draws their cursor scrolls with the text.
  useLayoutEffect(() => {
    if (ghost.current && area.current) ghost.current.scrollTop = area.current.scrollTop;
  }, [peer]);

  function resolve(keepMine: boolean) {
    const other = theirs.current!;
    theirs.current = null;
    revision.current = other.revision;
    synced.current = other.content;
    if (keepMine) {
      setStatus("saving");
      void save();
    } else {
      show(other.content);
      setStatus("saved");
    }
  }

  if (revoked) {
    return (
      <div className="container-page max-w-xl py-16 text-center">
        <Lock className="mx-auto size-8 text-muted" aria-hidden />
        <h1 className="mt-4 text-2xl font-semibold">Access removed</h1>
        <p className="mt-2 text-muted">The person who made this page has closed this link. Ask them for a new one if you still need it.</p>
        <Link href="/unote" className="btn btn-primary mt-6">Make your own page</Link>
      </div>
    );
  }

  return (
    <div className="container-page flex flex-col gap-3 py-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-52">
          <p className="text-sm"><Link href="/unote" className="text-muted hover:text-ink">Unote</Link> <span className="text-muted">/</span></p>
          <h1 className="truncate text-2xl font-semibold">{pageName(slug)}</h1>
        </div>
        <p className="flex items-center gap-1.5 text-sm text-muted" role="status">
          {status === "saving" ? <Loader2 className="size-4 animate-spin" /> : status === "saved" || status === "paused" ? <Check className="size-4 text-success" /> : <CircleAlert className="size-4 text-danger" />}
          {{ saved: "Saved", saving: "Saving…", conflict: "Changed elsewhere", error: message, paused: "Paused. Tap to continue." }[status]}
        </p>
        <ShareButton label="Copy link" />
        <QrButton secret={pinKey ?? undefined} />
        <button className="btn btn-secondary" disabled={empty} onClick={() => {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(new Blob([latest.current], { type: "text/plain;charset=utf-8" }));
          a.download = `${pageName(slug)}.txt`;
          a.click();
          URL.revokeObjectURL(a.href);
        }}><Download className="size-4" />.txt</button>
      </div>
      <div className={hidden || pinned ? "flex flex-wrap items-center gap-2 text-sm text-muted" : "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-brand-soft px-4 py-2.5 text-sm"}>
        {pinned
          ? <>
            <span className="flex min-w-0 flex-1 items-center gap-2"><KeyRound className="size-4 shrink-0" aria-hidden />Short link with a PIN. Others need the PIN to open this page.</span>
            {owner && (
              <Dialog title="Change PIN?" description="Everyone else is asked for the new PIN, and older QR codes stop working." triggerClassName="btn btn-secondary btn-sm" trigger={<><KeyRound className="size-4" />Change PIN</>}>
                <ActionForm action={newPin} className="space-y-4" resetOnSuccess>
                  <Field label="New 6-digit PIN" name="pin" {...PIN_FIELD} />
                  <Submit>Save new PIN</Submit>
                </ActionForm>
              </Dialog>
            )}
          </>
          : hidden
          ? <>
            <span className="flex min-w-0 flex-1 items-center gap-2"><Lock className="size-4 shrink-0" aria-hidden />Private link. Only people you give it to can open this page.</span>
            {owner && (
              <Dialog title="Use a short link" description="Your text moves to an address you can remember, opened with a PIN. This long link stops working." triggerClassName="btn btn-secondary btn-sm" trigger={<><KeyRound className="size-4" />Short link + PIN</>}>
                <ActionForm action={shorten} className="space-y-4">
                  <Field label="Name" name="name" defaultValue={pageName(slug)} minLength={2} maxLength={49} required autoComplete="off" />
                  <Field label="6-digit PIN" name="pin" {...PIN_FIELD} hint="Write it down. It cannot be shown again." />
                  <Submit>Move to short link</Submit>
                </ActionForm>
              </Dialog>
            )}
            {owner && (
              <Dialog title="Revoke access?" description="This link stops working for everyone you shared it with, and your text moves to a new link. Text they already copied stays with them."
                triggerClassName="btn btn-secondary btn-sm" trigger={<><Lock className="size-4" />Revoke access</>}>
                <div className="flex justify-end">
                  <button type="button" className="btn border-danger bg-danger text-white" disabled={revoking} onClick={() => void revoke()}>{revoking && <Loader2 className="size-4 animate-spin" />}Revoke and get a new link</button>
                </div>
              </Dialog>
            )}
          </>
          : <>
            <span className="flex min-w-0 flex-1 items-center gap-2"><Globe className="size-4 shrink-0" aria-hidden />Public page. Anyone who guesses the name “{slug}” can read and change it.</span>
            {claimable && (
              <Dialog title="Make this page yours?" description="This is your username. Set a PIN and only people who know it can open the page. The text stays." triggerClassName="btn btn-dark btn-sm" trigger={<><KeyRound className="size-4" />Set my PIN</>}>
                <ActionForm action={claimMyPage} className="space-y-4">
                  <Field label="6-digit PIN" name="pin" {...PIN_FIELD} />
                  <Submit>Make it mine</Submit>
                </ActionForm>
              </Dialog>
            )}
            <button type="button" className={cn("btn btn-sm", claimable ? "btn-secondary" : "btn-dark")} onClick={() => void copyToPrivate()}><Lock className="size-4" />Make a private copy</button>
          </>}
      </div>
      {status === "conflict" && (
        <div role="alert" className="card flex flex-wrap items-center gap-3 border-marker bg-marker/10 p-3 text-sm">
          <p className="flex-1">Someone else changed the same text while you were typing. Which version should stay?</p>
          <button className="btn btn-secondary btn-sm" onClick={() => resolve(false)}>Use theirs</button>
          <button className="btn btn-dark btn-sm" onClick={() => resolve(true)}>Keep mine</button>
        </div>
      )}
      <div className="relative">
        <textarea
          ref={area}
          defaultValue={initial.content}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={() => { composing.current = false; }}
          onChange={(e) => change(e.target.value)}
          onScroll={(e) => { if (ghost.current) ghost.current.scrollTop = e.currentTarget.scrollTop; }}
          maxLength={UNOTE_MAX_CHARS}
          aria-label="Page text"
          placeholder="Type or paste here…"
          className={`${TEXT} block w-full resize-none`}
        />
        {peer !== null && (
          // A see-through copy of the text, used only to place the other person's cursor.
          <div ref={ghost} aria-hidden className={`${TEXT} pointer-events-none absolute inset-0 overflow-hidden border-transparent bg-transparent text-transparent`}>
            {latest.current.slice(0, peer)}
            <span data-testid="peer-caret" className="relative">
              <span className="caret-blink absolute top-0 -left-px h-[1.3em] w-0.5 bg-[#f59300]" />
              <span className="absolute -top-4 -left-px rounded-full rounded-bl-none bg-[#f59300] px-1.5 text-[0.625rem] leading-4 font-bold whitespace-nowrap text-white">typing</span>
            </span>
            {latest.current.slice(peer)}
          </div>
        )}
      </div>
      <p ref={counter} className="text-right text-xs text-muted tabular-nums">{count(initial.content.length)}</p>
    </div>
  );
}
