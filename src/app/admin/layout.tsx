import { eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import { SectionNav } from "@/components/section-nav";
import { db, schema } from "@/db";
import { requireAdmin } from "@/server/auth";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const count = sql<number>`count(*)::int`;
  const [[pending], [open]] = await Promise.all([
    db.select({ n: count }).from(schema.notes).where(eq(schema.notes.status, "pending")),
    db.select({ n: count }).from(schema.reports).where(eq(schema.reports.status, "open")),
  ]);
  const items = [
    { href: "/admin", label: "Statistics" },
    { href: "/admin/resources", label: "Resources", badge: pending.n },
    { href: "/admin/reports", label: "Reports", badge: open.n },
    { href: "/admin/users", label: "Users" },
    { href: "/admin/taxonomy", label: "Categories" },
    { href: "/admin/unote", label: "Unote" },
    { href: "/admin/announce", label: "Announcements" },
    { href: "/admin/settings", label: "Settings" },
    { href: "/admin/activity", label: "Activity log" },
    { href: "/admin/user-activity", label: "User activity" },
  ];
  return (
    <div className="container-page grid grid-cols-[minmax(0,1fr)] content-start gap-6 py-8 lg:grid-cols-[12rem_minmax(0,1fr)]">
      <aside className="min-w-0"><SectionNav items={items} label="Administration" /></aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
