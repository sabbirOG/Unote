import Link from "next/link";
import { Logo } from "./logo";

const columns = [
  { title: "Explore", links: [["/notes", "Library"], ["/subjects", "Subjects"], ["/universities", "Universities"], ["/sameshare", "SameShare"]] },
  { title: "Contribute", links: [["/upload", "Upload"], ["/dashboard", "Dashboard"], ["/guidelines", "Community guidelines"]] },
  { title: "UNOTE", links: [["/about", "About"], ["/terms", "Terms"], ["/privacy", "Privacy"]] },
] as const;

export function Footer() {
  return (
    <footer className="mt-20 border-t border-line bg-surface">
      <div className="container-page grid grid-cols-3 gap-x-4 gap-y-8 py-12 md:grid-cols-[2fr_1fr_1fr_1fr] md:gap-8">
        <div className="col-span-3 md:col-span-1">
          <Logo />
          <p className="mt-3 max-w-xs text-sm text-muted">Academic notes, shared by students and reviewed before they go live.</p>
        </div>
        {columns.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <p className="text-sm font-semibold">{c.title}</p>
            <ul className="mt-3 space-y-2">
              {c.links.map(([href, label]) => <li key={href}><Link href={href} className="text-sm text-muted hover:text-ink">{label}</Link></li>)}
            </ul>
          </nav>
        ))}
      </div>
      <div className="container-page border-t border-line py-4 text-xs text-muted">© {new Date().getFullYear()} UNOTE</div>
    </footer>
  );
}
