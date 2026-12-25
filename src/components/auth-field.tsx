"use client";

import { AtSign, Eye, EyeOff, Landmark, LockKeyhole, Mail, UserRound } from "lucide-react";
import { useId, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useFormStateContext } from "./form";

const ICONS = { email: Mail, password: LockKeyhole, name: UserRound, username: AtSign, university: Landmark };

type Props = {
  label: string; name: string; icon: keyof typeof ICONS; hint?: string;
  /** Sits opposite the label, such as a "Forgot password?" link. */
  aside?: ReactNode;
  /** Options turn the field into a list. */
  children?: ReactNode;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "name">;

/** The soft, filled field used on the account pages. Password fields can be shown while typing. */
export function AuthField({ label, name, icon, hint, aside, children, type, ...props }: Props) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const { state } = useFormStateContext();
  const error = state?.fields?.[name];
  const Icon = ICONS[icon];
  const Tag = (children ? "select" : "input") as "input";
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3 text-sm">
        <label htmlFor={id} className="font-semibold">{label}</label>
        {aside}
      </div>
      <div className={cn("flex h-14 items-center gap-3 rounded-2xl bg-paper px-4 ring-1 transition-shadow focus-within:ring-2", error ? "ring-danger" : "ring-ink")}>
        <Icon className="size-5 shrink-0 text-muted" aria-hidden />
        <Tag id={id} name={name} type={children ? undefined : shown ? "text" : type} aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${id}-d` : undefined}
          className="h-full w-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted/85" {...props}>
          {children}
        </Tag>
        {type === "password" && (
          <button type="button" onClick={() => setShown(!shown)} aria-pressed={shown} aria-label="Show what I type" className="-mr-1 grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-brand-soft hover:text-ink">
            {shown ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
          </button>
        )}
      </div>
      {(error || hint) && <p id={`${id}-d`} className={cn("mt-1.5 text-xs", error ? "font-medium text-danger" : "text-muted")}>{error || hint}</p>}
    </div>
  );
}
