"use client";

import { CheckCircle2, FileUp, Loader2, X } from "lucide-react";
import { useRef, useState } from "react";
import { ACCEPT, FILE_TYPES, SEMESTERS, type FormState } from "@/lib/constants";
import { cn, formatBytes } from "@/lib/utils";
import { createNote, updateNote } from "@/server/actions/notes";
import type { Taxonomy } from "@/server/queries";
import { ActionForm, Field, FieldError, Submit } from "./form";

export type NoteDefaults = {
  id: string; title: string; description: string; keywords: string; courseCode: string;
  subjectId: number | null; categoryId: number | null; departmentId: number | null;
  universityId: number | null; semester: number | null;
};

type Upload =
  | { phase: "idle"; error?: string }
  | { phase: "uploading"; name: string; size: number; progress: number }
  | { phase: "done"; name: string; size: number; key: string };

function FilePicker({ maxMb, onPicked }: { maxMb: number; onPicked: (name: string) => void }) {
  const [upload, setUpload] = useState<Upload>({ phase: "idle" });
  const [dragging, setDragging] = useState(false);
  const request = useRef<XMLHttpRequest | null>(null);
  const input = useRef<HTMLInputElement>(null);

  function reset(error?: string) {
    request.current?.abort();
    request.current = null;
    if (input.current) input.current.value = "";
    setUpload({ phase: "idle", error });
  }

  async function start(file: File) {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!(ext in FILE_TYPES)) return reset(`Unsupported file type. Use ${Object.keys(FILE_TYPES).join(", ")}.`);
    if (!file.size) return reset("That file is empty.");
    if (file.size > maxMb * 1024 * 1024) return reset(`Files can be at most ${maxMb} MB.`);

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
        setUpload({ phase: "done", name: file.name, size: file.size, key: target.key });
        onPicked(file.name);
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
          const file = e.dataTransfer.files[0];
          if (file) void start(file);
        }}
        className={cn("flex cursor-pointer flex-col items-center rounded-3xl border-2 border-dashed bg-surface px-6 py-10 text-center transition-colors has-focus-visible:outline-2 has-focus-visible:outline-brand",
          dragging ? "border-brand bg-brand-soft" : "border-line hover:border-brand/50", upload.phase !== "idle" && "hidden")}
      >
        <FileUp className="size-8 text-brand" aria-hidden />
        <span className="mt-3 font-semibold">Drop a file here or click to choose</span>
        <span className="mt-1 text-sm text-muted">{Object.keys(FILE_TYPES).map((e) => e.toUpperCase()).join(", ")} · up to {maxMb} MB</span>
        <input ref={input} type="file" accept={ACCEPT} className="sr-only" onChange={(e) => e.target.files?.[0] && void start(e.target.files[0])} />
      </label>
      {upload.phase !== "idle" && (
        <div className="card flex items-center gap-3 p-4">
          {upload.phase === "done" ? <CheckCircle2 className="size-6 text-success" /> : <Loader2 className="size-6 animate-spin text-brand" />}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{upload.name}</p>
            <p className="text-xs text-muted" role="status">{formatBytes(upload.size)} · {upload.phase === "done" ? "Uploaded" : `Uploading ${upload.progress}%`}</p>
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
        <Field className="sm:col-span-2" as="textarea" label="Description" name="description" rows={4} maxLength={3000} required defaultValue={note?.description} hint="What does it cover, and who is it useful for?" />
        <Field as="select" label="Subject" name="subjectId" required defaultValue={note?.subjectId ?? ""}>{options(taxonomy.subjects, "Choose a subject")}</Field>
        <Field as="select" label="Category" name="categoryId" required defaultValue={note?.categoryId ?? ""}>{options(taxonomy.categories, "Choose a category")}</Field>
        {university
          ? <div><p className="label">University</p><p className="rounded-xl bg-brand-soft px-3.5 py-2.5 text-[0.9375rem]">{university}</p></div>
          : <Field as="select" label="University" name="universityId" optional defaultValue={note?.universityId ?? ""}>{options(taxonomy.universities, "Not specified")}</Field>}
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
            <input type="checkbox" name="rights" className="mt-1 size-4 accent-brand" />
            <span>I wrote this or have permission to share it, and it follows the community guidelines.</span>
          </label>
          <FieldError name="rights" />
        </div>
      )}
      <Submit className="btn btn-primary w-full sm:w-auto">{note ? "Save changes" : "Publish resource"}</Submit>
    </ActionForm>
  );
}
