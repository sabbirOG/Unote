import type { Metadata } from "next";
import { appUrl } from "./utils";

export const SITE = "NotesforNotes";

/** One line, cut at a word, short enough to be shown whole in search results. */
export function clip(text: string, max = 155) {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > max / 2 ? cut.lastIndexOf(" ") : undefined).replace(/[\s,.;:–—-]+$/, "")}…`;
}

/** Title, description, canonical address and sharing details for a public page. */
export function pageMeta({ title, description, path, index = true, type = "website", ownImage = false }: {
  title: string; description: string; path: string; index?: boolean; type?: "website" | "article";
  /** The page has its own opengraph-image file. Others must name the shared one, because setting openGraph drops it. */
  ownImage?: boolean;
}): Metadata {
  const summary = clip(description);
  return {
    title,
    description: summary,
    alternates: { canonical: path },
    // Pages without content yet stay out of search, but their links are still followed.
    ...(!index && { robots: { index: false, follow: true } }),
    openGraph: { siteName: SITE, type, title, description: summary, url: path, ...(!ownImage && { images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: SITE }] }) },
    twitter: { card: "summary_large_image", title, description: summary },
  };
}

/** "Binary trees — CSE 2215, UIU", leaving out whatever the title already says. */
export function noteTitle(note: { title: string; courseCode: string }, university?: { shortName: string } | null) {
  const has = (part: string) => note.title.toLowerCase().includes(part.toLowerCase());
  const extra = [note.courseCode, university?.shortName].filter((part): part is string => Boolean(part) && !has(part!));
  return extra.length ? `${note.title} — ${extra.join(", ")}` : note.title;
}

export const courseSlug = (code: string) => code.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const absolute = (path: string) => `${appUrl()}${path}`;

type NoteData = {
  title: string; description: string; slug: string; keywords: string; courseCode: string;
  ratingSum: number; ratingCount: number; createdAt: Date; updatedAt: Date;
};

/** Structured data for a note. Ratings appear only when real people have left some. */
export function noteJsonLd(note: NoteData, names: { author: string; username: string; subject?: string | null; university?: string | null; category?: string | null }) {
  return {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: note.title,
    description: clip(note.description, 300),
    url: absolute(`/notes/${note.slug}`),
    inLanguage: "en",
    isAccessibleForFree: true,
    educationalLevel: "University",
    datePublished: note.createdAt.toISOString(),
    dateModified: note.updatedAt.toISOString(),
    author: {
      "@type": "Person", name: names.author, url: absolute(`/u/${names.username}`),
      ...(names.university && { affiliation: { "@type": "CollegeOrUniversity", name: names.university } }),
    },
    publisher: { "@type": "Organization", name: SITE, url: absolute("/") },
    ...(names.category && { learningResourceType: names.category }),
    ...(names.subject && { about: { "@type": "Thing", name: names.subject } }),
    ...(note.courseCode && { educationalAlignment: { "@type": "AlignmentObject", alignmentType: "educationalSubject", targetName: note.courseCode } }),
    ...(note.keywords && { keywords: note.keywords }),
    ...(note.ratingCount > 0 && {
      aggregateRating: { "@type": "AggregateRating", ratingValue: Number((note.ratingSum / note.ratingCount).toFixed(1)), ratingCount: note.ratingCount, bestRating: 5, worstRating: 1 },
    }),
  };
}

export const breadcrumbJsonLd = (trail: Array<{ name: string; href: string }>) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: trail.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.name, item: absolute(t.href) })),
});
