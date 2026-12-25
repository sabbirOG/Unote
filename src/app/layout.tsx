import Link from "next/link";
import { getUser } from "@/server/auth";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/inter";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Suspense, type ReactNode } from "react";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Toaster } from "@/components/toaster";
import { appUrl } from "@/lib/utils";
import { getSettings } from "@/server/settings";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  const { GOOGLE_SITE_VERIFICATION: google, BING_SITE_VERIFICATION: bing } = process.env;
  return {
    metadataBase: new URL(appUrl()),
    title: { default: "NotesforNotes — Academic notes, shared well", template: "%s · NotesforNotes" },
    description: "Find, preview and share lecture notes, past papers, lab reports and study summaries, organised by university, subject and course.",
    applicationName: "NotesforNotes",
    openGraph: { siteName: "NotesforNotes", type: "website" },
    twitter: { card: "summary_large_image" },
    verification: { ...(google && { google }), ...(bing && { other: { "msvalidate.01": bing } }) },
  };
}

export const viewport: Viewport = { themeColor: "#fff5d1", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [{ announcement }, me] = await Promise.all([getSettings(), getUser()]);
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body className="flex min-h-dvh flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-ink focus:px-3 focus:py-2 focus:text-white">Skip to content</a>
        {announcement && <p className="bg-ink px-4 py-2 text-center text-sm text-white">{announcement}</p>}
        {me && !me.verified && <p className="bg-marker px-4 py-2 text-center text-sm text-ink">Confirm your email to upload, comment and follow. <Link href="/verify-email" className="font-bold underline">Confirm now</Link></p>}
        <Header />
        <main id="main" className="flex-1">{children}</main>
        <Footer />
        <Suspense><Toaster /></Suspense>
      </body>
    </html>
  );
}
