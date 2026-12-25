"use client";

import { Camera, CheckCircle2, FileUp, ImagePlus, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ACCEPT, FILE_TYPES, SEMESTERS, type FormState } from "@/lib/constants";
import { SHRINK_LIMIT, shrinkPdf } from "@/lib/compress-pdf";
import { MAX_PHOTOS, photosToPdf } from "@/lib/photos";
import { cn, formatBytes, plural } from "@/lib/utils";
import { createNote, updateNote } from "@/server/actions/notes";
import type { Taxonomy } from "@/server/queries";
import { ActionForm, Field, FieldError, Submit } from "./form";
import { PeopleField, type PersonInput } from "./people-field";
import { SubjectField } from "./subject-field";
import { UniversityField } from "./university-field";

export type NoteDefaults = {
  id: string; title: string; description: string; keywords: string; courseCode: string;
  subjectId: number | null; categoryId: number | null; departmentId: number | null;
  universityId: number | null; semester: number | null; people: PersonInput[];
};

type Upload =
  | { phase: "idle"; error?: string }
  | { phase: "shrinking"; name: string; size: number; progress: number }
  | { phase: "uploading"; name: string; size: number; progress: number }
  | { phase: "done"; name: string; size: number; key: string; was?: number };

const isPhoto = (file: File) => file.type.startsWith("image/");

/** Photos waiting to be combined, in page order. */
function PhotoPages({ photos, busy, onAdd, onRemove, onUpload }: {
  photos: File[]; busy: boolean; onAdd: (files: File[]) => void; onRemove: (index: number) => void; onUpload: () => void;
}) {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const next = photos.map((p) => URL.createObjectURL(p));
    setUrls(next);
    return () => next.forEach((u) => URL.revokeObjectURL(u));
  }, [photos]);
  return (
    <div className="card p-4">
      <p className="text-sm font-semibold">{plural(photos.length, "page")} from photos</p>
      <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {urls.map((url, i) => (
          <li key={url} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- a local preview, never served */}
            <img src={url} alt={`Page ${i + 1}`} className="aspect-[3/4] w-full rounded-lg border border-line object-cover" />
            <span className="absolute bottom-1 left-1 rounded-full bg-ink px-1.5 text-xs font-bold text-white">{i + 1}</span>
            <button type="button" disabled={busy} onClick={() => onRemove(i)} aria-label={`Remove page ${i + 1}`} className="absolute top-1 right-1 grid size-7 place-items-center rounded-full bg-ink text-white"><X className="size-4" /></button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <label className="btn btn-secondary cursor-pointer has-focus-visible:outline-2">
          <ImagePlus className="size-4" />Add page
          <input type="file" accept="image/*" multiple disabled={busy} className="sr-only" aria-label="Add page" onChange={(e) => { onAdd([...(e.target.files ?? [])]); e.target.value = ""; }} />
        </label>
        <button type="button" className="btn btn-dark" disabled={busy} onClick={onUpload}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}{busy ? "Preparing…" : `Use these ${plural(photos.length, "page")}`}
        </button>
      </div>
    </div>
  );
}

function FilePicker({ maxMb, onPicked }: { maxMb: number; onPicked: (name: string) => void }) {
  const [upload, setUpload] = useState<Upload>({ phase: "idle" });
  const [dragging, setDragging] = useState(false);
  const request = useRef<XMLHttpRequest | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  // Removing the file also stops a shrink that is under way.
  const attempt = useRef(0);

  /** Photos are collected first; anything else uploads straight away. */
  function pick(files: File[]) {
    if (!files.length) return;
    if (files.every(isPhoto)) {
      setUpload({ phase: "idle", error: photos.length + files.length > MAX_PHOTOS ? `Only the first ${MAX_PHOTOS} photos were kept. Upload the rest as another resource.` : undefined });
      setPhotos((current) => [...current, ...files].slice(0, MAX_PHOTOS));
    } else if (files.length === 1) void start(files[0]);
    else setUpload({ phase: "idle", error: "Choose one document, or several photos." });
    if (input.current) input.current.value = "";
  }

  async function usePhotos() {
    setBusy(true);
    try {
      const pdf = await photosToPdf(photos, maxMb * 1024 * 1024);
      setPhotos([]);
      await start(pdf, false);
    } catch (e) {
      setUpload({ phase: "idle", error: e instanceof Error ? e.message : "The photos could not be prepared." });
    } finally {
      setBusy(false);
    }
  }

  function reset(error?: string) {
    attempt.current++;
    request.current?.abort();
    request.current = null;
    if (input.current) input.current.value = "";
    setUpload({ phase: "idle", error });
  }

  async function start(file: File, suggestTitle = true) {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!(ext in FILE_TYPES)) return reset(`Unsupported file type. Use ${Object.keys(FILE_TYPES).join(", ")}.`);
    if (!file.size) return reset("That file is empty.");
    const limit = maxMb * 1024 * 1024;
    let was: number | undefined;
    if (file.size > limit) {
      // Too big to send as it is. PDFs, scans above all, can usually be made to fit.
      if (ext !== "pdf" || file.size > SHRINK_LIMIT) return reset(`Files can be at most ${maxMb} MB.${ext === "pdf" ? "" : " Save it as a PDF and it can be shrunk for you."}`);
      const mine = ++attempt.current;
      const { name, size } = file;
      setUpload({ phase: "shrinking", name, size, progress: 0 });
      const small = await shrinkPdf(file, limit, (progress) => mine === attempt.current && setUpload({ phase: "shrinking", name, size, progress }), () => mine !== attempt.current)
        .catch(() => null);
      if (mine !== attempt.current) return;
      if (!small) return reset(`This PDF could not be shrunk below ${maxMb} MB. Split it into parts and upload each.`);
      was = size;
      file = small;
    }

    setUpload({ phase: "uploading", name: file.name, size: file.size, progress: 0 });
    try {
      const res = await fetch("/api/uploads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: file.name, size: file.size }),
      });
      const target = await res.json();
      if (!res.ok) return reset(target.error);

      const xhr = (request.current = new XMLHttpRequest());
      xhr.upload.onprogress = (e) => e.lengthComputable &&
        setUpload({ phase: "uploading", name: file.name, size: file.size, progress: Math.round((e.loaded / e.total) * 100) });
      xhr.onload = () => {
        if (xhr.status >= 300) return reset("The upload failed. Try again.");
        setUpload({ phase: "done", name: file.name, size: file.size, key: target.key, was });
        if (suggestTitle) onPicked(file.name);
      };
      xhr.onerror = () => reset("The upload failed. Check your connection and try again.");
      xhr.open("PUT", target.url);
      xhr.setRequestHeader("Content-Type", target.contentType);
      xhr.send(file);
    } catch {
      reset("The upload failed. Check your connection and try again.");
    }
  }

  return (
    <div>
      <input type="hidden" name="fileKey" value={upload.phase === "done" ? upload.key : ""} />
      <input type="hidden" name="fileName" value={upload.phase === "done" ? upload.name : ""} />
      <label
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          pick([...e.dataTransfer.files]);
        }}
        className={cn("flex cursor-pointer flex-col items-center rounded-3xl border-2 border-dashed bg-surface px-6 py-10 text-center transition-colors has-focus-visible:outline-2 has-focus-visible:outline-brand",
          dragging ? "border-brand bg-brand-soft" : "border-line hover:border-brand/50", (upload.phase !== "idle" || photos.length > 0) && "hidden")}
      >
        <FileUp className="size-8 text-brand" aria-hidden />
        <span className="mt-3 font-semibold">Drop a file or photos, or tap to choose</span>
        <span className="mt-1 text-sm text-muted">{Object.keys(FILE_TYPES).map((e) => e.toUpperCase()).join(", ")}, JPG, PNG · up to {maxMb} MB, bigger PDFs are shrunk for you</span>
        <input ref={input} type="file" accept={`${ACCEPT},image/*`} multiple className="sr-only" onChange={(e) => pick([...(e.target.files ?? [])])} />
      </label>
      {/* Opens the camera directly on phones and tablets. */}
      {upload.phase === "idle" && !photos.length && (
        <label className="btn btn-secondary mt-3 hidden w-full cursor-pointer pointer-coarse:flex">
          <Camera className="size-4" />Take a photo of your notes
          <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Take a photo of your notes" onChange={(e) => { pick([...(e.target.files ?? [])]); e.target.value = ""; }} />
        </label>
      )}
      {upload.phase === "idle" && photos.length > 0 && (
        <PhotoPages photos={photos} busy={busy} onAdd={pick} onRemove={(i) => setPhotos(photos.filter((_, j) => j !== i))} onUpload={() => void usePhotos()} />
      )}
      {upload.phase !== "idle" && (
        <div className="card flex items-center gap-3 p-4">
          {upload.phase === "done" ? <CheckCircle2 className="size-6 text-success" /> : <Loader2 className="size-6 animate-spin text-brand" />}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{upload.name}</p>
            <p className="text-xs text-muted" role="status">{formatBytes(upload.size)} · {upload.phase === "done" ? "Uploaded" : upload.phase === "shrinking" ? `Shrinking to fit ${upload.progress}%` : `Uploading ${upload.progress}%`}
              {upload.phase === "done" && upload.was && ` · shrunk from ${formatBytes(upload.was)}; check the pages are readable`}</p>
            {upload.phase === "uploading" && (
              <div className="mt-2 h-1.5 overflow-hidden rounded bg-sunken" role="progressbar" aria-valuenow={upload.progress} aria-valuemin={0} aria-valuemax={100} aria-label="Upload progress">
                <div className="h-full bg-marker transition-[width]" style={{ width: `${upload.progress}%` }} />
              </div>
            )}
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => reset()} aria-label="Remove file"><X className="size-4" /></button>
        </div>
      )}
      {upload.phase === "idle" && upload.error && <p role="alert" className="mt-2 text-sm font-medium text-danger">{upload.error}</p>}
      <FieldError name="fileKey" />
    </div>
  );
}

/** `university` is set when the uploader belongs to one, which fixes where the notes are filed. */
export function NoteForm({ taxonomy, maxMb, note, university }: { taxonomy: Taxonomy; maxMb: number; note?: NoteDefaults; university?: string }) {
  const [title, setTitle] = useState(note?.title ?? "");
  const action = (note ? updateNote : createNote) as (s: FormState, f: FormData) => Promise<FormState>;
  const options = (list: Array<{ id: number; name: string }>, placeholder: string) => (
    <>
      <option value="">{placeholder}</option>
      {list.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </>
  );
  const codes = [...new Set(taxonomy.courses.map((c) => c.code))];

  return (
    <ActionForm action={action} className="space-y-6">
      {note && <input type="hidden" name="id" value={note.id} />}
      {!note && <FilePicker maxMb={maxMb} onPicked={(name) => setTitle((t) => t || name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "))} />}

      <div className="card grid gap-4 p-5 sm:grid-cols-2">
        <Field className="sm:col-span-2" label="Title" name="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} required placeholder="Binary trees and heaps — lecture summary" />
        <Field className="sm:col-span-2" as="textarea" label="Description" name="description" rows={4} style={{ resize: "none" }} maxLength={3000} required defaultValue={note?.description} hint="What does it cover, and who is it useful for?" />
        <PeopleField className="sm:col-span-2" initial={note?.people} />
        <SubjectField subjects={taxonomy.subjects} defaultValue={note?.subjectId} />
        <Field as="select" label="Category" name="categoryId" required defaultValue={note?.categoryId ?? ""}>{options(taxonomy.categories, "Choose a category")}</Field>
        {university
          ? <div><p className="label">University</p><p className="rounded-xl bg-brand-soft px-3.5 py-2.5 text-[0.9375rem]">{university}</p></div>
          : <UniversityField universities={taxonomy.universities} defaultValue={note?.universityId} optional />}
        <Field as="select" label="Department" name="departmentId" optional defaultValue={note?.departmentId ?? ""}>{options(taxonomy.departments, "From the subject")}</Field>
        <Field label="Course code" name="courseCode" optional maxLength={20} list="course-codes" defaultValue={note?.courseCode} placeholder="CSE 2215" />
        <datalist id="course-codes">{codes.map((c) => <option key={c} value={c} />)}</datalist>
        <Field as="select" label="Semester" name="semester" optional defaultValue={note?.semester ?? ""}>
          <option value="">Not specified</option>
          {SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
        </Field>
        <Field className="sm:col-span-2" label="Keywords" name="keywords" optional maxLength={200} defaultValue={note?.keywords} hint="Separate with commas" placeholder="trees, heaps, recursion" />
      </div>

      {!note && (
        <div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="rights" className="mt-1 size-4 shrink-0 accent-brand" />
            <span>I wrote this or have permission to share it, and it follows the community guidelines.</span>
          </label>
          <FieldError name="rights" />
        </div>
      )}
      <Submit className="btn btn-primary w-full sm:w-auto">{note ? "Save changes" : "Publish resource"}</Submit>
    </ActionForm>
  );
}
