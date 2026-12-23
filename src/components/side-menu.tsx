"use client";

import { ArrowUpRight, Menu, MonitorSmartphone, PenLine, Search, Upload, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type FormEvent } from "react";
import { cn } from "@/lib/utils";
import { logout } from "@/server/actions/auth";
import { Logo } from "./logo";

type Person = { name: string; username: string; isAdmin: boolean };

// The three things you can make, in the same colours as their cards on the homepage.
const TILES = [
  { href: "/notebook", label: "Notebook", icon: PenLine, color: "bg-honey" },
  { href: "/unote", label: "Unote", icon: MonitorSmartphone, color: "bg-ink text-white" },
  { href: "/upload", label: "Upload", icon: Upload, color: "border border-line bg-surface" },
];

/** The menu for screens too narrow for the header links. It takes the whole screen. */
export function SideMenu({ person }: { person: Person | null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const path = usePathname();
  const router = useRouter();
  const close = () => dialog.current?.close();
  useEffect(() => dialog.current?.close(), [path]);

  function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
    e.currentTarget.reset();
    close();
    router.push(q ? `/notes?q=${encodeURIComponent(q)}` : "/notes");
  }

  const places = [
    ["/", "Home"], ["/notes", "Library"], ["/subjects", "Subjects"], ["/universities", "Universities"],
    ...(person ? [["/dashboard", "Dashboard"], ["/dashboard/saved", "Saved"]] : []),
    ...(person?.isAdmin ? [["/admin", "Admin"]] : []),
  ];

  return (
    <div className="lg:hidden">
      <button type="button" className="btn btn-secondary btn-sm px-2.5" onClick={() => dialog.current?.showModal()} aria-label="Open menu" aria-haspopup="dialog">
        <Menu className="size-4" />
      </button>
      <dialog ref={dialog} className="sheet" aria-label="Menu">
        <div className="mx-auto flex min-h-full max-w-xl flex-col px-4 pt-3">
          <div className="flex items-center justify-between">
            <Logo />
            <button type="button" className="btn btn-dark btn-sm px-2.5" onClick={close} aria-label="Close menu"><X className="size-4" /></button>
          </div>

          <div className="panel mt-4 p-3">
            <form onSubmit={search} role="search" className="flex items-center gap-2 rounded-full bg-surface p-1.5 pl-4 shadow-sm">
              <Search className="size-4 shrink-0 text-muted" aria-hidden />
              <input type="search" name="q" className="min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none" placeholder="What are you studying?" aria-label="Search notes" maxLength={100} />
              <button className="btn btn-dark btn-sm">Search</button>
            </form>
            <ul className="mt-3 grid grid-cols-3 gap-2">
              {TILES.map(({ href, label, icon: Icon, color }) => (
                <li key={href}>
                  <Link href={href} onClick={close} className={cn("flex aspect-square flex-col justify-between rounded-3xl p-3.5", color)} aria-current={path === href ? "page" : undefined}>
                    <Icon className="size-6" aria-hidden />
                    <span className="font-display text-base font-semibold">{label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <nav aria-label="Menu" className="mt-4 text-center">
            <ul>
              {places.map(([href, label]) => {
                const active = href === "/" ? path === "/" : path === href;
                return (
                  <li key={href}>
                    <Link href={href} onClick={close} aria-current={active ? "page" : undefined}
                      className="inline-flex items-center gap-1.5 py-1.5 font-display text-3xl font-semibold tracking-tight">
                      <span className={cn(active && "marker")}>{label}</span>
                      {active && <ArrowUpRight className="size-5" aria-hidden />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="mt-auto pt-6">
            {person ? (
              <div className="flex items-center justify-center gap-3">
                <Link href={`/u/${person.username}`} onClick={close} className="min-w-0 truncate text-sm font-semibold">{person.name}</Link>
                <form action={logout}><button className="btn btn-secondary btn-sm">Log out</button></form>
              </div>
            ) : (
              <div className="flex justify-center gap-2">
                <Link href="/login" onClick={close} className="btn btn-secondary">Log in</Link>
                <Link href="/register" onClick={close} className="btn btn-dark">Sign up</Link>
              </div>
            )}
            <p className="mt-4 flex justify-center gap-4 text-xs text-muted">
              {[["/about", "About"], ["/guidelines", "Guidelines"], ["/privacy", "Privacy"]].map(([href, label]) => <Link key={href} href={href} onClick={close}>{label}</Link>)}
            </p>
            {/* The same signature as the hero and footer. */}
            <svg viewBox="0 0 1000 135" className="mt-3 block w-full" aria-hidden="true">
              <text x="0" y="146" textLength="1000" lengthAdjust="spacingAndGlyphs" fontSize="180" fontWeight="800" letterSpacing="-6" fill="var(--color-honey)">
                Notes<tspan fill="#f59300">for</tspan>Notes
              </text>
            </svg>
          </div>
        </div>
      </dialog>
    </div>
  );
}
