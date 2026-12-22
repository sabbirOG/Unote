"use client";

import { Check, CircleAlert, Download, Loader2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ShareButton } from "@/components/reactions";
import { PAD_MAX_CHARS } from "@/lib/constants";
import { readPad, savePad } from "@/server/actions/pads";

type Status = "saved" | "editing" | "saving" | "conflict" | "error";

export function PadEditor({ slug, initial }: { slug: string; initial: { content: string; revision: number } }) {
  const [text, setText] = useState(initial.content);
  const [status, setStatus] = useState<Status>("saved");
  const [message, setMessage] = useState("");
  const latest = useRef(initial.content);
  const synced = useRef(initial.content);
  const revision = useRef(initial.revision);
  const saving = useRef(false);
  const theirs = useRef<{ content: string; revision: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const save = useCallback(async () => {
    if (saving.current || theirs.current || latest.current === synced.current) return;
    saving.current = true;
    setStatus("saving");
    const sending = latest.current;
    try {
      const result = await savePad(slug, sending, revision.current);
      if (result.status === "saved") {
        synced.current = sending;
        revision.current = result.revision;
        setStatus(latest.current === sending ? "saved" : "editing");
      } else if (result.status === "conflict") {
        theirs.current = result;
        setStatus("conflict");
      } else {
        setMessage(result.message);
        setStatus("error");
      }
    } catch {
      setMessage("Offline. Your text is still here.");
      setStatus("error");
    } finally {
      saving.current = false;
    }
    // Anything typed while the request was in flight still needs saving.
    if (latest.current !== sending && !theirs.current) timer.current = setTimeout(save, 800);
  }, [slug]);

  function change(value: string) {
    setText(value);
    latest.current = value;
    if (!theirs.current) setStatus("editing");
    clearTimeout(timer.current);
    timer.current = setTimeout(save, 800);
  }

  // Pull other people's edits while we have nothing unsaved, and retry failed saves.
  useEffect(() => {
    const poll = setInterval(async () => {
      if (document.hidden || saving.current || theirs.current) return;
      if (latest.current !== synced.current) return void save();
      const remote = await readPad(slug).catch(() => null);
      if (remote && remote.revision !== revision.current && latest.current === synced.current) {
        revision.current = remote.revision;
        synced.current = latest.current = remote.content;
        setText(remote.content);
      }
    }, 4000);
    const warn = (e: BeforeUnloadEvent) => latest.current !== synced.current && e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => {
      clearInterval(poll);
      window.removeEventListener("beforeunload", warn);
      clearTimeout(timer.current);
      void save();
    };
  }, [slug, save]);

  function resolve(keepMine: boolean) {
    const other = theirs.current!;
    theirs.current = null;
    revision.current = other.revision;
    synced.current = other.content;
    if (keepMine) {
      setStatus("editing");
      void save();
    } else {
      latest.current = other.content;
      setText(other.content);
      setStatus("saved");
    }
  }

  return (
    <div className="container-page flex flex-col gap-3 py-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm"><Link href="/pad" className="text-muted hover:text-ink">Pads</Link> <span className="text-muted">/</span></p>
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
          <p className="flex-1">Someone else saved this pad while you were typing. Which version should stay?</p>
          <button className="btn btn-secondary btn-sm" onClick={() => resolve(false)}>Use theirs</button>
          <button className="btn btn-dark btn-sm" onClick={() => resolve(true)}>Keep mine</button>
        </div>
      )}
      <textarea
        value={text}
        onChange={(e) => change(e.target.value)}
        maxLength={PAD_MAX_CHARS}
        aria-label="Pad content"
        placeholder="Start writing…"
        className="ruled field min-h-[60vh] resize-y p-5 leading-7"
        style={{ backgroundAttachment: "local" }}
      />
      <p className="text-right text-xs text-muted tabular-nums">{text.length.toLocaleString("en")} / {PAD_MAX_CHARS.toLocaleString("en")} characters · anyone with this link can edit</p>
    </div>
  );
}
