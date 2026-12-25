"use client";

import { Bookmark, ChevronDown, LayoutDashboard, LogOut, Settings, Shield, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { logout } from "@/server/actions/auth";
import { cn } from "@/lib/utils";
import { Avatar } from "./ui";

type Item = { href: string; label: string };

export function NavLinks({ items }: { items: Item[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="ml-6 hidden items-center gap-1 lg:flex">
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={path.startsWith(i.href) ? "page" : undefined}
          className={cn("rounded-full px-3 py-1.5 text-sm font-medium transition-colors", path.startsWith(i.href) ? "bg-brand-soft text-ink" : "text-muted hover:text-ink")}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

/** Open state that closes on navigation, Escape and outside clicks. */
export function useDisclosure() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key !== "Escape" : ref.current?.contains(e.target as Node)) return;
      // Closed from inside with the keyboard, it hands its place back to its button.
      if (e instanceof KeyboardEvent && ref.current?.contains(document.activeElement)) ref.current.querySelector<HTMLElement>("[aria-expanded]")?.focus();
      setOpen(false);
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, [open]);
  return { open, setOpen, ref };
}

const menuItem = "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium hover:bg-sunken";

export function UserMenu({ user }: { user: { name: string; username: string; isAdmin: boolean } }) {
  const { open, setOpen, ref } = useDisclosure();
  return (
    <div ref={ref} className="relative">
      <button className="flex items-center gap-1 rounded-full" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Account menu">
        <Avatar name={user.name} />
        <ChevronDown className="size-4 text-muted max-[22.5rem]:hidden" aria-hidden />
      </button>
      {open && (
        <div className="card rise absolute right-0 mt-2 max-h-[calc(100dvh-5rem)] w-56 overflow-y-auto p-1.5 shadow-xl [scrollbar-color:var(--color-honey)_transparent] [scrollbar-width:thin]">
          <p className="truncate px-3 py-2 text-xs text-muted">Signed in as <strong className="text-ink">{user.name}</strong></p>
          <Link className={menuItem} href="/dashboard"><LayoutDashboard className="size-4" />Dashboard</Link>
          <Link className={menuItem} href="/dashboard/saved"><Bookmark className="size-4" />Saved</Link>
          <Link className={menuItem} href={`/u/${user.username}`}><User className="size-4" />Public profile</Link>
          <Link className={menuItem} href="/dashboard/settings"><Settings className="size-4" />Settings</Link>
          {user.isAdmin && <Link className={menuItem} href="/admin"><Shield className="size-4" />Admin</Link>}
          <form action={logout} className="mt-1 border-t border-line pt-1">
            <button className={menuItem}><LogOut className="size-4" />Log out</button>
          </form>
        </div>
      )}
    </div>
  );
}
