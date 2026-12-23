import Link from "next/link";
import { cn } from "@/lib/utils";

/** Switches between the two forms and keeps the page the visitor was heading to. */
export function AuthTabs({ active, next }: { active: "login" | "register"; next: string }) {
  return (
    <nav aria-label="Account" className="mb-8 grid grid-cols-2 rounded-full bg-sunken p-1.5 text-center text-sm font-semibold">
      {([["login", "Log in"], ["register", "Sign up"]] as const).map(([page, label]) => (
        <Link key={page} href={`/${page}?next=${encodeURIComponent(next)}`} aria-current={active === page ? "page" : undefined}
          className={cn("rounded-full py-2.5 transition-colors", active === page ? "bg-ink text-white" : "text-muted hover:text-ink")}>{label}</Link>
      ))}
    </nav>
  );
}
