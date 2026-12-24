"use client";

import { X } from "lucide-react";
import { useId, useRef, type ReactNode } from "react";

export function Dialog({ trigger, title, description, children, triggerClassName = "btn btn-secondary", triggerLabel, onOpen }: {
  trigger: ReactNode; title: string; description?: string; children: ReactNode;
  triggerClassName?: string; triggerLabel?: string; onOpen?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  return (
    <>
      <button type="button" className={triggerClassName} aria-label={triggerLabel} title={triggerLabel} onClick={() => { onOpen?.(); ref.current?.showModal(); }}>
        {trigger}
      </button>
      <dialog ref={ref} aria-labelledby={id} onClick={(e) => e.target === ref.current && ref.current?.close()}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={id} className="text-lg font-semibold">{title}</h2>
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => ref.current?.close()} aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </dialog>
    </>
  );
}
