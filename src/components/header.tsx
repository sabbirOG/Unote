import { Search } from "lucide-react";
import Link from "next/link";
import { getUser } from "@/server/auth";
import { Bell } from "./bell";
import { Logo } from "./logo";
import { NavLinks, UserMenu } from "./nav";
import { SideMenu } from "./side-menu";

export const NAV = [
  { href: "/notes", label: "Library" },
  { href: "/upload", label: "Upload" },
  { href: "/notebook", label: "Notebook" },
  { href: "/unote", label: "Unote" },
  { href: "/subjects", label: "Subjects" },
  { href: "/universities", label: "Universities" },
];

export async function Header() {
  const user = await getUser();
  const person = user && { name: user.displayName, username: user.username, isAdmin: user.role === "admin" };
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur-sm">
      <div className="container-page flex h-16 items-center gap-3 max-[22.5rem]:gap-2">
        <SideMenu person={person || null} />
        <Link href="/" aria-label="NotesforNotes home" className="flex"><Logo /></Link>
        <NavLinks items={NAV} />
        <div className="ml-auto flex items-center gap-2 max-[22.5rem]:gap-1">
          {/* Signed in on a phone there is no room beside the bell; the menu has search. */}
          <Link href="/notes" className={user ? "btn btn-ghost btn-sm hidden sm:inline-flex" : "btn btn-ghost btn-sm"} aria-label="Search the library"><Search className="size-4" /></Link>
          {user && <Bell userId={user.id} />}
          {person ? <UserMenu user={person} /> : (
            <>
              <Link href="/login" className="btn btn-ghost btn-sm hidden sm:inline-flex">Log in</Link>
              <Link href="/register" className="btn btn-secondary btn-sm hidden sm:inline-flex">Sign up</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
