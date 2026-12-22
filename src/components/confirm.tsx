"use client";

import type { ReactNode } from "react";
import type { FormState } from "@/lib/constants";
import { Dialog } from "./dialog";
import { ActionForm, Submit } from "./form";

/** A destructive action behind an explicit confirmation. */
export function ConfirmAction({ action, fields, trigger, title, description, confirmLabel, triggerClassName = "btn btn-danger btn-sm", triggerLabel }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  fields: Record<string, string | number>;
  trigger: ReactNode; title: string; description: string; confirmLabel: string;
  triggerClassName?: string; triggerLabel?: string;
}) {
  return (
    <Dialog trigger={trigger} title={title} description={description} triggerClassName={triggerClassName} triggerLabel={triggerLabel}>
      <ActionForm action={action} className="space-y-3">
        {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <div className="flex justify-end">
          <Submit className="btn border-danger bg-danger text-white">{confirmLabel}</Submit>
        </div>
      </ActionForm>
    </Dialog>
  );
}
