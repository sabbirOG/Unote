"use client";

import { CircleAlert, Loader2 } from "lucide-react";
import { createContext, useActionState, useContext, useEffect, useId, useRef, startTransition, type ReactNode } from "react";
import type { FormState } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { toast } from "./toaster";

type Action = (state: FormState, form: FormData) => Promise<FormState>;
const Ctx = createContext<{ state: FormState; pending: boolean }>({ state: null, pending: false });
export const useFormStateContext = () => useContext(Ctx);

export function ActionForm({
  action, children, className, resetOnSuccess, inlineSuccess, toastErrors,
}: {
  action: Action; children: ReactNode; className?: string;
  resetOnSuccess?: boolean; inlineSuccess?: boolean; toastErrors?: boolean;
}) {
  // Notify from the action itself: a successful action can remove this form (e.g. an approved
  // item leaving the review queue) before any effect would run.
  const [state, dispatch, pending] = useActionState(async (previous: FormState, form: FormData) => {
    const result = await action(previous, form);
    if (result?.ok && !inlineSuccess) toast(result.ok);
    if (result?.error && toastErrors) toast(result.error, "error");
    return result;
  }, null);
  const ref = useRef<HTMLFormElement>(null);
  const waiting = useRef(false);

  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
    if (state?.error && !toastErrors) ref.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [state, resetOnSuccess, toastErrors]);

  return (
    <Ctx.Provider value={{ state, pending }}>
      <form
        ref={ref}
        action={dispatch}
        className={className}
        onSubmit={(e) => {
          // Submit manually so typed values survive a validation error.
          e.preventDefault();
          const submitter = (e.nativeEvent as SubmitEvent).submitter;
          const form = e.currentTarget;
          const send = () => startTransition(() => dispatch(new FormData(form, submitter)));
          // A bot check gives a new pass a moment after each try; sending before it arrives would fail.
          const ready = () => !form.querySelector("[data-bot-check]") || Boolean(form.querySelector<HTMLInputElement>('[name="cf-turnstile-response"]')?.value);
          if (ready()) return send();
          if (waiting.current) return;
          waiting.current = true;
          const until = Date.now() + 8000;
          const timer = setInterval(() => {
            if (!ready() && Date.now() < until) return;
            clearInterval(timer);
            waiting.current = false;
            send();
          }, 100);
        }}
      >
        {state?.error && !toastErrors && (
          <p role="alert" className="flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {state.error}
          </p>
        )}
        {state?.ok && inlineSuccess && (
          <p role="status" className="rounded-lg bg-success-soft px-3 py-2.5 text-sm text-success">{state.ok}</p>
        )}
        {children}
      </form>
    </Ctx.Provider>
  );
}

export function Submit({ children, className = "btn btn-primary", name, value, title }: {
  children: ReactNode; className?: string; name?: string; value?: string; title?: string;
}) {
  const { pending } = useFormStateContext();
  return (
    <button type="submit" className={className} disabled={pending} name={name} value={value} title={title} aria-label={title}>
      {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

type FieldProps = {
  label: string; name: string; hint?: string; className?: string; optional?: boolean;
  as?: "input" | "textarea" | "select"; children?: ReactNode;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "name"> & { rows?: number };

export function Field({ label, name, hint, className, optional, as = "input", children, ...props }: FieldProps) {
  const id = useId();
  const { state } = useFormStateContext();
  const error = state?.fields?.[name];
  const Tag = as as "input";
  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label}
        {optional && <span className="ml-1 font-normal text-muted">(optional)</span>}
      </label>
      <Tag id={id} name={name} className="field" aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${id}-d` : undefined} {...props}>
        {children}
      </Tag>
      {(error || hint) && (
        <p id={`${id}-d`} className={cn("mt-1 text-xs", error ? "font-medium text-danger" : "text-muted")}>{error || hint}</p>
      )}
    </div>
  );
}

export function FieldError({ name }: { name: string }) {
  const { state } = useFormStateContext();
  const error = state?.fields?.[name];
  return error ? <p className="mt-1 text-xs font-medium text-danger">{error}</p> : null;
}
