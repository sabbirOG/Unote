import type { Metadata } from "next";
import { SectionNav } from "@/components/section-nav";
import { requireUser } from "@/server/auth";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false } };

const items = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/uploads", label: "My uploads" },
  { href: "/dashboard/saved", label: "Saved" },
  { href: "/dashboard/notifications", label: "Notifications" },
  { href: "/dashboard/downloads", label: "Downloads" },
  { href: "/dashboard/settings", label: "Settings" },
];

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await requireUser("/dashboard");
  return (
    <div className="container-page grid grid-cols-[minmax(0,1fr)] content-start gap-6 py-8 lg:grid-cols-[12rem_minmax(0,1fr)]">
      <aside className="min-w-0"><SectionNav items={items} label="Dashboard" /></aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
