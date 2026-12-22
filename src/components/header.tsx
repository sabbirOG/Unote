import { Search, Upload } from "lucide-react";
import Link from "next/link";
import { getUser } from "@/server/auth";
import { Logo } from "./logo";
import { MobileNav, NavLinks, UserMenu } from "./nav";

export const NAV = [
  { href: "/notes", label: "Library" },
  { href: "/subjects", label: "Subjects" },
  { href: "/universities", label: "Universities" },
  { href: "/sameshare", label: "SameShare" },
];

export async function Header() {
  const user = await getUser();
  const person = user && { name: user.displayName, username: user.username, isAdmin: user.role === "admin" };
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur-sm">
      <div className="container-page flex h-16 items-center gap-3">
        <Link href="/" aria-label="UNOTE home"><Logo /></Link>
        <NavLinks items={NAV} />
        <div className="ml-auto flex items-center gap-2">
          <Link href="/notes" className="btn btn-ghost btn-sm" aria-label="Search the library"><Search className="size-4" /></Link>
          <Link href="/upload" className="btn btn-primary btn-sm hidden sm:inline-flex"><Upload className="size-4" />Upload</Link>
          {person ? <UserMenu user={person} /> : (
            <>
              <Link href="/login" className="btn btn-ghost btn-sm hidden sm:inline-flex">Log in</Link>
              <Link href="/register" className="btn btn-secondary btn-sm hidden sm:inline-flex">Sign up</Link>
            </>
          )}
          <MobileNav items={NAV} signedIn={Boolean(person)} />
        </div>
      </div>
    </header>
  );
}
