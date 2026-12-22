"use client";

import { Check, CircleAlert, Download, Loader2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ShareButton } from "@/components/reactions";
import { SAMESHARE_MAX_CHARS } from "@/lib/constants";
import { mergeText, moveCaret } from "@/lib/merge";
import { readShare, saveShare, type Share } from "@/server/actions/sameshare";

type Status = "saved" | "editing" | "saving" | "conflict" | "error";

// How soon typing is sent, and how often other people's typing is fetched.
const SAVE_MS = 500;
const POLL_MS = 1200;

export function ShareEditor({ slug, initial }: { slug: string; initial: Share }) {
  const [text, setText] = useState(initial.content);
  const [status, setStatus] = useState<Status>("saved");
  const [message, setMessage] = useState("");
  const latest = useRef(initial.content);
  const synced = useRef(initial.content);
  const revision = useRef(initial.revision);
  const saving = useRef(false);
  const composing = useRef(false);
  const theirs = useRef<Share | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const area = useRef<HTMLTextAreaElement>(null);
  const caret = useRef<[number, number] | null>(null);

  const show = useCallback((next: string) => {
    const el = area.current;
    if (el && document.activeElement === el) {
      caret.current = [moveCaret(el.value, next, el.selectionStart), moveCaret(el.value, next, el.selectionEnd)];
    }
    latest.current = next;
    setText(next);
  }, []);

  // Replacing the text would otherwise throw the cursor to the end.
  useLayoutEffect(() => {
    if (caret.current) area.current?.setSelectionRange(...caret.current);
    caret.current = null;
  }, [text]);

  /** Fold someone else's version into ours. */
  const receive = useCallback((remote: Share) => {
    // Changing the text under a half-typed character breaks input methods; try again on the next round.
    if (composing.current) return;
    if (remote.revision === 0) {
      // Removed by a moderator: do not put it back from this tab.
      revision.current = 0;
      synced.current = "";
      show("");
      setStatus("saved");
      return;
    }
    if (remote.revision <= revision.current) return;
    const merged = mergeText(synced.current, latest.current, remote.content);
    if (!merged.clean) {
      theirs.current = remote;
      setStatus("conflict");
      return;
    }
    revision.current = remote.revision;
    synced.current = remote.content;
    show(merged.text);
    setStatus(merged.text === remote.content ? "saved" : "editing");
  }, [show]);

  const save = useCallback(async function run() {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (saving.current || theirs.current || latest.current === synced.current) return;
    saving.current = true;
    setStatus("saving");
    const sending = latest.current;
    let failed = false;
    try {
      const result = await saveShare(slug, sending, revision.current);
      if (result.status === "saved") {
        synced.current = sending;
        revision.current = result.revision;
        setStatus(latest.current === sending ? "saved" : "editing");
      } else if (result.status === "conflict") {
        receive(result);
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
    // Anything typed or merged while the request was in flight still needs saving. Failures wait for the next poll.
    if (!failed && !theirs.current && latest.current !== synced.current) timer.current ??= setTimeout(run, SAVE_MS);
  }, [slug, receive]);

  function change(value: string) {
    setText(value);
    latest.current = value;
    if (!theirs.current) setStatus("editing");
    // Not reset on each keystroke, so others see the text while you are still typing.
    timer.current ??= setTimeout(save, SAVE_MS);
  }

  useEffect(() => {
    const poll = setInterval(async () => {
      if (document.hidden || saving.current || theirs.current) return;
      if (latest.current !== synced.current) return void save();
      const remote = await readShare(slug, revision.current).catch(() => null);
      if (remote) {
        receive(remote);
        if (latest.current !== synced.current) void save();
      }
    }, POLL_MS);
    const warn = (e: BeforeUnloadEvent) => latest.current !== synced.current && e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => {
      clearInterval(poll);
      window.removeEventListener("beforeunload", warn);
      void save();
    };
  }, [slug, save, receive]);

  function resolve(keepMine: boolean) {
    const other = theirs.current!;
    theirs.current = null;
    revision.current = other.revision;
    synced.current = other.content;
    if (keepMine) {
      setStatus("editing");
      void save();
    } else {
      show(other.content);
      setStatus("saved");
    }
  }

  return (
    <div className="container-page flex flex-col gap-3 py-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm"><Link href="/sameshare" className="text-muted hover:text-ink">SameShare</Link> <span className="text-muted">/</span></p>
          <h1 className="truncate text-2xl font-semibold">{slug}</h1>
        </div>
        <p className="flex items-center gap-1.5 text-sm text-muted" role="status">
          {status === "saving" ? <Loader2 className="size-4 animate-spin" /> : status === "saved" ? <Check className="size-4 text-success" /> : status !== "editing" && <CircleAlert className="size-4 text-danger" />}
          {{ saved: "Saved", editing: "Editing…", saving: "Saving…", conflict: "Changed elsewhere", error: message }[status]}
        </p>
        <ShareButton label="Copy link" />
        <button className="btn btn-secondary" disabled={!text} onClick={() => {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
          a.download = `${slug}.txt`;
          a.click();
          URL.revokeObjectURL(a.href);
        }}><Download className="size-4" />.txt</button>
      </div>
      {status === "conflict" && (
        <div role="alert" className="card flex flex-wrap items-center gap-3 border-marker bg-marker/10 p-3 text-sm">
          <p className="flex-1">Someone else changed the same text while you were typing. Which version should stay?</p>
          <button className="btn btn-secondary btn-sm" onClick={() => resolve(false)}>Use theirs</button>
          <button className="btn btn-dark btn-sm" onClick={() => resolve(true)}>Keep mine</button>
        </div>
      )}
      <textarea
        ref={area}
        value={text}
        onCompositionStart={() => { composing.current = true; }}
        onCompositionEnd={() => { composing.current = false; }}
        onChange={(e) => change(e.target.value)}
        maxLength={SAMESHARE_MAX_CHARS}
        aria-label="Page text"
        placeholder="Type or paste here…"
        className="ruled field min-h-[60vh] resize-y p-5 leading-7"
        style={{ backgroundAttachment: "local" }}
      />
      <p className="text-right text-xs text-muted tabular-nums">{text.length.toLocaleString("en")} / {SAMESHARE_MAX_CHARS.toLocaleString("en")} characters · anyone with this link can edit</p>
    </div>
  );
}
